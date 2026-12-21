# What changed in this step (models only)

New apps: core, catalog, inventory, orders, shop (models, migrations, admin).
Edited: config/settings.py (INSTALLED_APPS), accounts/models.py
(+ User.staff_type), rbac/models.py (+ audit actions),
rbac/constants.py (+ 3 permissions and role grants).
Added: requirements.txt re-saved as UTF-8, .env.example, import_catalog command.
NOT done yet (next steps): API views/serializers for catalog, cart, orders,
payments; moving InAppNotification into its own app; frontend restructure.
Existing endpoints are untouched and keep working.
