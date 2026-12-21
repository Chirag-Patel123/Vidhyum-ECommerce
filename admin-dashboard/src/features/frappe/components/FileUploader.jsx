import {
  Alert,
  Box,
  Button,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import { IconUpload } from "@tabler/icons-react";
import { useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { uploadFrappeFileApi } from "@/features/frappe/api/frappe.api";
import DashboardCard from "@/shared/components/DashboardCard";

export default function FileUploader() {
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const handleFileChange = (event) => {
    const selected = event.target.files?.[0] || null;
    setFile(selected);
    setProgress(0);
    setResult(null);
    setError("");
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setProgress(0);
    setResult(null);
    setError("");
    try {
      const data = await uploadFrappeFileApi(file, setProgress);
      setResult(data);
      setFile(null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to upload file to Frappe."));
    } finally {
      setUploading(false);
    }
  };

  return (
    <DashboardCard
      title="Upload Document (Frappe Files)"
      subtitle="Store private documents directly in Frappe File storage (Admin / Superadmin)"
    >
      <Stack spacing={2}>
        {error ? <Alert severity="error">{error}</Alert> : null}
        {result ? (
          <Alert severity="success">
            Uploaded: <strong>{result.file_name}</strong>
            {result.file_url ? ` (${result.file_url})` : ""}
          </Alert>
        ) : null}

        <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
          <Button variant="outlined" component="label" disabled={uploading}>
            Choose File
            <input type="file" hidden onChange={handleFileChange} />
          </Button>
          <Typography variant="body2" color="text.secondary">
            {file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : "No file selected"}
          </Typography>
        </Box>

        <Box>
          <Button
            variant="contained"
            onClick={handleUpload}
            disabled={!file || uploading}
            startIcon={<IconUpload size={16} />}
          >
            {uploading ? "Uploading..." : "Upload to Frappe"}
          </Button>
        </Box>

        {uploading || progress > 0 ? (
          <LinearProgress variant="determinate" value={progress} />
        ) : null}
      </Stack>
    </DashboardCard>
  );
}
