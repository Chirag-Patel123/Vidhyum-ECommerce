import { Link } from "react-router-dom";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { AlertCircle, ArrowLeftRight, CheckCircle2, Clock, PackageCheck, RefreshCcw, ShieldCheck } from "lucide-react";

const SECTIONS = [
  {
    icon: Clock,
    title: "1. Return & Replacement Window",
    points: [
      "You can raise a return, replacement, or exchange request within 7 days of delivery for damaged, defective, or wrong items.",
      "Orders are eligible once marked as Delivered in your account.",
      "Keep the original packaging, serial stickers, manuals, and GST invoice handy for pickup verification.",
    ],
  },
  {
    icon: CheckCircle2,
    title: "2. Eligible vs. Non-Eligible Items",
    points: [
      "Eligible: Damaged in transit, manufacturing defect, wrong SKU/variant delivered, missing accessories, or item not as described.",
      "Non-eligible: Cut-to-length cables, custom-assembled panels, items showing physical misuse, or products returned without serial/batch tags.",
    ],
  },
  {
    icon: PackageCheck,
    title: "3. Pickup, Inspection & Quality Check",
    points: [
      "Once your request is approved, our logistics partner schedules a reverse pickup or shares return warehouse drop instructions.",
      "Our QA team inspects returned electrical components within 2 business days of receipt at our warehouse.",
      "Resellable unopened stock returns to sellable inventory; damaged/defective units are moved to quarantine for warranty claims.",
    ],
  },
  {
    icon: RefreshCcw,
    title: "4. Refund Method & Timelines",
    points: [
      "Razorpay orders: Refunded automatically to the original payment method within 5–7 business days.",
      "UPI / Bank Transfer / PO orders: Finance initiates a manual bank refund and records the UTR reference number.",
      "Cash on Delivery (COD): Provide your UPI ID or bank account details while submitting the return request.",
      "A GST Credit Note (CN-…) linked to your original invoice is generated once the refund is processed.",
    ],
  },
  {
    icon: ArrowLeftRight,
    title: "5. Replacements",
    points: [
      "If you choose Replacement, a fresh unit is dispatched after approval/inspection at no extra shipping cost.",
      "If the exact SKU is out of stock, our team will offer a refund or an equivalent approved model.",
    ],
  },
];

export default function ReturnPolicyPage() {
  return (
    <div className="min-h-screen">
      <Header />
      <main className="container mx-auto max-w-4xl px-4 py-8 sm:py-12">
        <div className="mb-8 rounded-2xl border bg-card p-6 sm:p-8">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <ShieldCheck className="h-3.5 w-3.5" /> Buyer Protection Policy
          </div>
          <h1 className="text-2xl font-bold sm:text-3xl">Return, Replacement & Refund Policy</h1>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            Clear, transparent resolution for damaged, defective, or incorrect industrial electrical orders placed on Vidhyum.
          </p>
        </div>

        <div className="space-y-4">
          {SECTIONS.map((sec) => (
            <section key={sec.title} className="rounded-xl border bg-card p-5 sm:p-6">
              <div className="mb-3 flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <sec.icon className="h-5 w-5" />
                </div>
                <h2 className="text-base font-semibold sm:text-lg">{sec.title}</h2>
              </div>
              <ul className="space-y-2 pl-5 text-sm text-muted-foreground list-disc">
                {sec.points.map((pt) => (
                  <li key={pt}>{pt}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/50 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold text-foreground">Need to raise a return or replacement?</p>
              <p className="text-muted-foreground">Open My Orders, select your delivered order, and click Request Return / Replace.</p>
            </div>
          </div>
          <Link to="/account" className="w-full sm:w-auto">
            <Button className="w-full sm:w-auto">Go to My Orders</Button>
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
