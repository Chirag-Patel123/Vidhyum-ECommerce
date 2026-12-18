import { useState } from "react";
import { Header } from "../components/layout/Header";
import { Footer } from "../components/layout/Footer";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { FileText, Upload } from "lucide-react";

export default function RFQPage() {
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitted(true);
    toast({ title: "Quote Request Submitted", description: "Our team will get back to you within 24 hours." });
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
              <div><Label>Name *</Label><Input required placeholder="Your name" /></div>
              <div><Label>Company Name *</Label><Input required placeholder="Company name" /></div>
              <div><Label>Email *</Label><Input required type="email" placeholder="Email address" /></div>
              <div><Label>Phone *</Label><Input required placeholder="Phone number" /></div>
            </div>
            <div><Label>Product Name / Part Number *</Label><Input required placeholder="e.g., LC1D09, 3RT2015" /></div>
            <div className="grid gap-4 md:grid-cols-2">
              <div><Label>Quantity *</Label><Input required type="number" min={1} placeholder="Required quantity" /></div>
              <div><Label>Required Delivery Date</Label><Input type="date" /></div>
            </div>
            <div><Label>Specifications / Additional Details</Label><Textarea placeholder="Any specific requirements, voltage, current rating, etc." rows={4} /></div>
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
            <Button type="submit" size="lg" className="w-full">Submit Quote Request</Button>
          </form>
        </div>
      </div>
      <Footer />
    </div>
  );
}