"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Check, X, Loader2, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldGroup } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { addEventSpace, updateEventSpace, deleteEventSpace } from "@/app/(app)/settings/actions";
import { useI18n } from "@/lib/i18n/provider";

export type EventSpaceItem = {
  id: string;
  name: string;
  capacity: number | null;
  description: string | null;
};

export function EventSpacesManager({ items }: { items: EventSpaceItem[] }) {
  const router = useRouter();
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();

  // Add form state
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("");
  const [description, setDescription] = useState("");

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCapacity, setEditCapacity] = useState("");
  const [editDescription, setEditDescription] = useState("");

  // Delete confirmation
  const [deletingItem, setDeletingItem] = useState<EventSpaceItem | null>(null);

  function handleAdd() {
    if (!name.trim() || pending) return;
    const capNum = capacity.trim() ? Number(capacity) : null;
    startTransition(async () => {
      const result = await addEventSpace({
        name: name.trim(),
        capacity: capNum && Number.isFinite(capNum) ? capNum : null,
        description: description.trim() || undefined,
      });
      if (!result.ok) {
        toast.error(result.error || t("common.somethingWentWrong"));
        return;
      }
      toast.success(t("settings.eventSpaceAdded"));
      setName("");
      setCapacity("");
      setDescription("");
      router.refresh();
    });
  }

  function startEdit(item: EventSpaceItem) {
    setEditingId(item.id);
    setEditName(item.name);
    setEditCapacity(item.capacity != null ? String(item.capacity) : "");
    setEditDescription(item.description ?? "");
  }

  function cancelEdit() {
    setEditingId(null);
  }

  function handleUpdate(id: string) {
    if (!editName.trim() || pending) return;
    const capNum = editCapacity.trim() ? Number(editCapacity) : null;
    startTransition(async () => {
      const result = await updateEventSpace(id, {
        name: editName.trim(),
        capacity: capNum && Number.isFinite(capNum) ? capNum : null,
        description: editDescription.trim() || undefined,
      });
      if (!result.ok) {
        toast.error(result.error || t("common.somethingWentWrong"));
        return;
      }
      toast.success(t("settings.eventSpaceUpdated"));
      setEditingId(null);
      router.refresh();
    });
  }

  function confirmDelete() {
    if (!deletingItem || pending) return;
    const id = deletingItem.id;
    startTransition(async () => {
      const result = await deleteEventSpace(id);
      setDeletingItem(null);
      if (!result.ok) {
        toast.error(result.error || t("settings.deleteEventSpaceFailed"));
        return;
      }
      toast.success(t("settings.eventSpaceDeleted"));
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.eventSpaces")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {items.length === 0 ? (
          <p className="text-sm text-text-secondary">{t("settings.noEventSpacesYet")}</p>
        ) : (
          <div className="divide-y divide-border rounded-[var(--radius-md)] border border-border">
            {items.map((item) => (
              <div key={item.id} className="p-3.5">
                {editingId === item.id ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder={t("settings.eventSpaceName")}
                      />
                      <Input
                        type="number"
                        min={1}
                        value={editCapacity}
                        onChange={(e) => setEditCapacity(e.target.value)}
                        placeholder={t("settings.eventSpaceCapacity")}
                      />
                      <Input
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        placeholder={t("settings.eventSpaceDescription")}
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleUpdate(item.id)}
                        disabled={pending || !editName.trim()}
                      >
                        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{" "}
                        {t("common.save")}
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={cancelEdit} disabled={pending}>
                        <X className="h-3.5 w-3.5" /> {t("common.cancel")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary">{item.name}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-text-secondary">
                        {item.capacity != null && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" /> {t("reservations.upTo")} {item.capacity}{" "}
                            {t("common.guests")}
                          </span>
                        )}
                        {item.description && <span>{item.description}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => startEdit(item)}
                        aria-label={t("settings.editEventSpace")}
                        className="h-8 w-8"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => setDeletingItem(item)}
                        aria-label={t("settings.removeItem", { name: item.name })}
                        className="h-8 w-8 text-text-secondary hover:text-error"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="space-y-3 rounded-[var(--radius-md)] bg-muted/40 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t("settings.addEventSpace")}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FieldGroup>
              <Label>{t("settings.eventSpaceName")}</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("settings.eventSpacePlaceholder")}
              />
            </FieldGroup>
            <FieldGroup>
              <Label>
                {t("settings.eventSpaceCapacity")} ({t("common.optional")})
              </Label>
              <Input
                type="number"
                min={1}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                placeholder="100"
              />
            </FieldGroup>
            <FieldGroup>
              <Label>
                {t("settings.eventSpaceDescription")} ({t("common.optional")})
              </Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </FieldGroup>
          </div>
          <Button type="button" variant="outline" onClick={handleAdd} disabled={pending || !name.trim()}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{" "}
            {t("settings.addEventSpace")}
          </Button>
        </div>

        <Dialog open={!!deletingItem} onOpenChange={(next) => !next && setDeletingItem(null)}>
          <DialogContent size="sm">
            <DialogHeader>
              <DialogTitle>{t("common.areYouSure")}</DialogTitle>
              <DialogDescription>{t("common.deleteConfirm")}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeletingItem(null)} disabled={pending}>
                {t("common.cancel")}
              </Button>
              <Button type="button" variant="destructive" onClick={confirmDelete} disabled={pending}>
                {pending && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("common.delete")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
