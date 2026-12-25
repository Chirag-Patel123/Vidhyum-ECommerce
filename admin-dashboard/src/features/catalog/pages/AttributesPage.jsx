import { useCallback, useEffect, useState } from "react";
import { Alert, Box, Button, Card, Chip, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { getApiErrorMessage } from "@/shared/api/client";
import { useAuth } from "@/features/auth/context/AuthContext";
import { catalogApi } from "../api/catalog.api";
import AttributeDialog from "../components/AttributeDialog";

export default function AttributesPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("sku.manage");
  const [attributes, setAttributes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [attrs, cats] = await Promise.all([catalogApi.getAttributes(), catalogApi.getCategories()]);
      setAttributes(attrs || []);
      setCategories(cats || []);
      setError("");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load attributes."));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const names = (ids) => ids.map((id) => categories.find((c) => c.id === id)?.name).filter(Boolean).join(", ");

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
        <Typography variant="h4" fontWeight={700}>Attributes</Typography>
        {canManage && <Button variant="contained" onClick={() => setEditing({})}>Add Attribute</Button>}
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                {["Name", "Values", "Categories", "Status", ""].map((h) => <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>)}
              </TableRow>
            </TableHead>
            <TableBody>
              {attributes.map((a) => (
                <TableRow key={a.id} hover>
                  <TableCell>{a.name}</TableCell>
                  <TableCell>{a.values.filter((v) => v.is_active).map((v) => v.value).join(", ")}</TableCell>
                  <TableCell>{names(a.categories) || "Not set"}</TableCell>
                  <TableCell><Chip size="small" label={a.is_active ? "Active" : "Inactive"} color={a.is_active ? "success" : "default"} /></TableCell>
                  <TableCell align="right">{canManage && <Button size="small" onClick={() => setEditing(a)}>Edit</Button>}</TableCell>
                </TableRow>
              ))}
              {!attributes.length && <TableRow><TableCell colSpan={5} align="center">No attributes yet.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>
      <AttributeDialog attribute={editing} categories={categories} onClose={() => setEditing(null)} onSaved={load} />
    </Box>
  );
}