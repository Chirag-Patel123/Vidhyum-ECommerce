import { useCallback, useEffect, useState } from "react";
import { Header } from "../components/layout/Header";
import { Footer } from "../components/layout/Footer";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { FileText, Upload } from "lucide-react";
import { api, tokenStore } from "@/lib/api";

const initialForm = {
  name: "",
  company: "",
  email: "",
  phone: "",
  partNumber: "",
  quantity: "",
  requiredBy: "",
  specifications: "",
};

const STATUS_LABEL = {
  new: "New",
  in_progress: "In Progress",
  quoted: "Quote Sent",
  closed: "Closed",
};

const STATUS_VARIANT = {
  new: "secondary",
  in_progress: "default",
  quoted: "default",
  closed: "outline",
};

export default function RFQPage() {
  const [form, setForm] = useState(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!tokenStore.get()) return;
    setLoadingHistory(true);
    try {
      const data = await api("/quotes", { auth: true });
      setHistory(data.quotes || []);
    } catch {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api("/quotes", {
        method: "POST",
        body: {
          name: form.name,
          company: form.company,
          email: form.email,
          phone: form.phone,
          partNumber: form.partNumber,
          quantity: Number(form.quantity),
          requiredBy: form.requiredBy || null,
          specifications: form.specifications,
        },
        auth: true,
      });
      setSubmitted(true);
      setForm(initialForm);
      loadHistory();
      toast({ title: "Quote Request Submitted", description: "Our team will get back to you within 24 hours." });
    } catch (err) {
      toast({
        title: "Submission Failed",
        description: err.message || "Could not submit your quote request. Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen">
        <Header />
        <div className="container mx-auto flex flex-col items-center px-4 py-20 text-center">
          <FileText className="mb-4 h-16 w-16 text-success" />
          <h1 className="mb-2 text-2xl font-bold">Quote Request Received</h1>
          <p className="mb-6 text-muted-foreground">We'll review your requirements and get back to you within 24 hours.</p>
          <Button onClick={() => setSubmitted(false)}>Submit Another Request</Button>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Header />
      <div className="container mx-auto px-4 py-8">
        <div className="mx-auto max-w-2xl">
          <h1 className="mb-2 text-2xl font-bold">Request for Quotation</h1>
          <p className="mb-8 text-muted-foreground">Need bulk pricing or custom specifications? Submit your requirements below.</p>

          <form onSubmit={handleSubmit} className="space-y-6 rounded-lg border bg-card p-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div><Label>Name *</Label><Input required value={form.name} onChange={set("name")} placeholder="Your name" /></div>
              <div><Label>Company Name *</Label><Input required value={form.company} onChange={set("company")} placeholder="Company name" /></div>
              <div><Label>Email *</Label><Input required type="email" value={form.email} onChange={set("email")} placeholder="Email address" /></div>
              <div><Label>Phone *</Label><Input required value={form.phone} onChange={set("phone")} placeholder="Phone number" /></div>
            </div>
            <div><Label>Product Name / Part Number *</Label><Input required value={form.partNumber} onChange={set("partNumber")} placeholder="e.g., LC1D09, 3RT2015" /></div>
            <div className="grid gap-4 md:grid-cols-2">
              <div><Label>Quantity *</Label><Input required type="number" min={1} value={form.quantity} onChange={set("quantity")} placeholder="Required quantity" /></div>
              <div><Label>Required Delivery Date</Label><Input type="date" value={form.requiredBy} onChange={set("requiredBy")} /></div>
            </div>
            <div><Label>Specifications / Additional Details</Label><Textarea value={form.specifications} onChange={set("specifications")} placeholder="Any specific requirements, voltage, current rating, etc." rows={4} /></div>
            <div>
              <Label>Upload Datasheet or Specification File</Label>
              <div className="mt-2 flex items-center justify-center rounded-lg border-2 border-dashed p-8">
                <div className="text-center">
                  <Upload className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Drag & drop or click to upload</p>
                  <p className="text-xs text-muted-foreground">PDF, DOC, XLS up to 10MB</p>
                </div>
              </div>
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Quote Request"}
            </Button>
          </form>

          {tokenStore.get() && (
            <div className="mt-10">
              <h2 className="mb-4 text-xl font-bold">My Quote Requests</h2>
              {loadingHistory ? (
                <p className="text-sm text-muted-foreground">Loading your past quotes...</p>
              ) : history.length === 0 ? (
                <p className="text-sm text-muted-foreground">You haven't submitted any quote requests yet.</p>
              ) : (
                <div className="space-y-3">
                  {history.map((q) => (
                    <div key={q.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
                      <div>
                        <p className="font-semibold">
                          RFQ #{q.id} · {q.part_number}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Qty: {q.quantity}
                          {q.required_by ? ` · Required by ${q.required_by}` : ""}
                          {q.created_at ? ` · Submitted ${new Date(q.created_at).toLocaleDateString("en-IN")}` : ""}
                        </p>
                      </div>
                      <Badge variant={STATUS_VARIANT[q.status] || "secondary"}>
                        {STATUS_LABEL[q.status] || q.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <Footer />
    </div>
  );
}
