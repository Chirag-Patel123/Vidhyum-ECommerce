# Database guide

ONE PostgreSQL database holds everything: staff, buyers, roles, products,
stock, orders. The old Node/SQLite shop database is gone; the shop will talk
to this Django API instead.

## Setup

```bash
createdb -E UTF8 user_management        # the database MUST be UTF8
cp .env.example .env                    # then fill in DB_PASSWORD etc.
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_rbac              # roles, permissions, demo users
python manage.py import_catalog path/to/products.json   # 48 sample products
```

## Apps and what each one owns

| App         | Owns (tables)                                                                 | Question it answers          |
|-------------|--------------------------------------------------------------------------------|------------------------------|
| `core`      | CompanyProfile (1 row), TimeStampedModel base class                            | Who is the seller?           |
| `rbac`      | Role, Permission, AuditLog                                                     | Who may do what? What happened? |
| `accounts`  | User (staff AND buyers), EmailOTP, InAppNotification                           | Who is this person?          |
| `catalog`   | Category, Brand, Product (= SKU), ProductImage                                 | What do we sell?             |
| `inventory` | Warehouse, StockLevel, StockMovement, Supplier, Material, MaterialStock, BillOfMaterialItem, MaterialRequest(+Item) | How many do we have? |
| `orders`    | Address, Order, OrderItem, OrderStatusHistory, Payment, Invoice                | What did buyers purchase and pay? |
| `shop`      | CartItem, WishlistItem, QuoteRequest                                           | Storefront extras            |

Rule: an app may point (ForeignKey) to apps on its left in the table's
dependency chain, never the other way round:
`core -> rbac -> accounts -> catalog -> inventory -> orders / shop`.

## How the tables connect

```
User --(role)--> Role --(many)--> Permission
 |
 |--< Address
 |--< Order >-- OrderItem --> Product
 |      |--< Payment
 |      |--< OrderStatusHistory
 |      '--1 Invoice
 |--< CartItem / WishlistItem --> Product
 '--< QuoteRequest

Product --> Brand, Category (Category can have a parent)
Product --< ProductImage
Product --< StockLevel >-- Warehouse        (how many, where)
StockLevel changes are logged in StockMovement (append-only history)
Product --< BillOfMaterialItem >-- Material --> Supplier
```

## Roles (same as before, one list for the whole system)

superadmin, admin, warehouse-manager, sku-manager, materials, accountant,
staff, buyer. A shop customer is simply a User with role `buyer`.
New permissions: `orders.manage` (fulfil orders), `finance.verify`
(approve payments), `invoices.view`. Run `seed_rbac` again to apply them.

## Rules the database enforces (so bad data cannot get in)

* Product price > 0; original price >= price; SKU unique.
* Only one primary image per product; only one default address per user.
* Reserved stock can never exceed stock on hand.
* `Order.total = subtotal + shipping_fee`; `line_total = unit_price x quantity`.
* The same Razorpay payment id cannot be saved twice.

## Conventions for new code

1. Every model inherits `core.models.TimeStampedModel`.
2. Money = `DecimalField`, never float. Choices = `TextChoices` inside the model.
3. Orders store snapshots (name, price, address) so history never changes.
4. Change stock only by writing a `StockMovement` and updating `StockLevel`
   in the same `transaction.atomic()` block, using `select_for_update()`.
5. Business logic goes in `services.py` per app, not inside views or models.
6. Secrets (Razorpay keys, SMTP password) stay in `.env`, not in the database.
