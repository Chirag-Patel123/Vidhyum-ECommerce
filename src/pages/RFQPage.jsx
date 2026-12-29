import { useCallback, useEffect, useRef, useState } from "react";
import { Header } from "../components/layout/Header";
import { Footer } from "../components/layout/Footer";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { FileText, Loader2, Paperclip, Upload, X } from "lucide-react";
import { api, tokenStore } from "@/lib/api";

const ALLOWED_EXT = [".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".png", ".jpg", ".jpeg", ".webp"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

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
  const [attachment, setAttachment] = useState(null); // { url, fileName, size }
  const [uploadingFile, setUploadingFile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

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

  const uploadSelectedFile = async (file) => {
    if (!file) return;
    const dotIdx = file.name.lastIndexOf(".");
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : "";
    if (!ALLOWED_EXT.includes(ext)) {
      toast({
        title: "Unsupported file type",
        description: "Please upload PDF, DOC, DOCX, XLS, XLSX, CSV, PNG, JPG, or WEBP.",
        variant: "destructive",
      });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      toast({
        title: "File too large",
        description: "Maximum allowed file size is 10 MB.",
        variant: "destructive",
      });
      return;
    }
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api("/quotes/upload", { method: "POST", body: fd, auth: true });
      setAttachment({ url: res.url, fileName: res.fileName || file.name, size: res.size || file.size });
      toast({ title: "File uploaded", description: `${file.name} attached to your quote request.` });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err.message || "Could not upload file. Please try again.",
        variant: "destructive",
      });
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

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
          attachmentUrl: attachment?.url || "",
        },
        auth: true,
      });
      setSubmitted(true);
      setForm(initialForm);
      setAttachment(null);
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
              <Label htmlFor="rfq-file-upload">Upload Datasheet or Specification File</Label>
              <input
                ref={fileInputRef}
                id="rfq-file-upload"
                type="file"
                accept={ALLOWED_EXT.join(",")}
                className="sr-only"
                onChange={(e) => uploadSelectedFile(e.target.files?.[0])}
              />
              {attachment ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 p-3.5 sm:p-4">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Paperclip className="h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{attachment.fileName}</p>
                      <p className="text-xs text-muted-foreground">{formatBytes(attachment.size)} · Ready to submit</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={attachment.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Preview
                    </a>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={() => setAttachment(null)}
                      aria-label="Remove uploaded file"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => !uploadingFile && fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if ((e.key === "Enter" || e.key === " ") && !uploadingFile) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    uploadSelectedFile(e.dataTransfer?.files?.[0]);
                  }}
                  className={`mt-2 flex cursor-pointer items-center justify-center rounded-lg border-2 border-dashed p-6 transition-colors sm:p-8 ${
                    dragActive
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/60 hover:bg-muted/30"
                  } ${uploadingFile ? "pointer-events-none opacity-70" : ""}`}
                >
                  <div className="text-center">
                    {uploadingFile ? (
                      <>
                        <Loader2 className="mx-auto mb-2 h-8 w-8 animate-spin text-primary" />
                        <p className="text-sm font-medium">Uploading file…</p>
                      </>
                    ) : (
                      <>
                        <Upload className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                        <p className="text-sm font-medium text-foreground">Drag & drop or click to upload</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">PDF, DOC, DOCX, XLS, XLSX, CSV, or images up to 10MB</p>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={submitting || uploadingFile}>
              {submitting ? "Submitting..." : uploadingFile ? "Uploading file..." : "Submit Quote Request"}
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
                        {q.attachment_url && (
                          <a
                            href={q.attachment_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            <Paperclip className="h-3 w-3" /> View Attachment
                          </a>
                        )}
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
