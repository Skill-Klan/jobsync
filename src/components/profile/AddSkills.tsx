"use client";
import { FormShell, FormShellFooter } from "./form-shell/FormShell";
import { useInlineAutosave } from "./form-shell/useInlineAutosave";
import { useEffect, useState, useTransition, useRef } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { PlusCircle, X } from "lucide-react";
import { DialogFooter } from "../ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "../ui/form";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Loader } from "lucide-react";
import { toastSuccess, toastError } from "@/lib/toast";
import { TagInput } from "../myjobs/TagInput";
import { Tag } from "@/models/job.model";
import { ResumeSection, Skill } from "@/models/profile.model";
import { addSkillsSection, updateSkillsSection } from "@/actions/profile.actions";
import { getAllTags } from "@/actions/tag.actions";
import { APP_CONSTANTS } from "@/lib/constants";
import {
  AddSkillsFormSchema,
  UpdateSkillsFormSchema,
} from "@/models/skills.schema";
import { useTranslations } from "@/i18n/client";
type AddSkillsProps = {
  // Edited in the page beside the live preview, saving by itself (R2b).
  inline?: boolean;
  resumeId: string | undefined;
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
  skillsToEdit?: ResumeSection | null;
};

function AddSkills({
  resumeId,
  dialogOpen,
  setDialogOpen,
  skillsToEdit,
  inline,
}: AddSkillsProps) {
  const isEditing = !!skillsToEdit;
  const t = useTranslations("profile");
  // A suggestion in the user's language; once saved it is their heading.
  const defaultSectionTitle = t("skills.defaultTitle");
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [isPending, startTransition] = useTransition();

  const form = useForm<z.infer<typeof AddSkillsFormSchema>>({
    resolver: zodResolver(AddSkillsFormSchema),
    defaultValues: {
      resumeId: resumeId ?? "",
      sectionTitle: defaultSectionTitle,
      categories: [{ label: "", tagIds: [] }],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "categories",
  });

  const seeded = useRef(false);
  useEffect(() => {
    if (!dialogOpen) return;
    // In the page the form is seeded once: a save refreshes the resume, and
    // seeding again would overwrite what is being typed.
    if (inline) {
      if (seeded.current) return;
      seeded.current = true;
    }
    getAllTags().then((tags) => {
      if (Array.isArray(tags)) {
        setAllTags(tags);
      } else {
        toastError(t("skills.loadFailed"));
      }
    });

    if (isEditing && skillsToEdit) {
      const skills = [...(skillsToEdit.skills ?? [])].sort(
        (a, b) => a.order - b.order,
      );
      // Group by category preserving insertion order
      const categoryMap = new Map<string, Skill[]>();
      for (const skill of skills) {
        const key = skill.category ?? "";
        if (!categoryMap.has(key)) categoryMap.set(key, []);
        categoryMap.get(key)!.push(skill);
      }
      const categories = Array.from(categoryMap.entries()).map(
        ([label, items]) => ({
          label,
          tagIds: items.map((s) => s.tagId),
        }),
      );
      form.reset({
        resumeId: resumeId ?? "",
        sectionTitle: skillsToEdit.sectionTitle,
        categories: categories.length > 0 ? categories : [{ label: "", tagIds: [] }],
      });
    } else {
      form.reset({
        resumeId: resumeId ?? "",
        sectionTitle: defaultSectionTitle,
        categories: [{ label: "", tagIds: [] }],
      });
    }
    // t and the default title are read when the dialog opens, not tracked:
    // re-running on their identity would reset what the person typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inline, dialogOpen, isEditing, skillsToEdit, resumeId, form]);

  const handleTagCreated = (newTag: Tag) => {
    setAllTags((prev) =>
      prev.some((t) => t.id === newTag.id) ? prev : [...prev, newTag],
    );
  };

  const persist = (data: z.infer<typeof AddSkillsFormSchema>) =>
    isEditing && skillsToEdit?.id
      ? updateSkillsSection({
          ...data,
          sectionId: skillsToEdit.id,
        } as z.infer<typeof UpdateSkillsFormSchema>)
      : addSkillsSection(data);
  const autosave = useInlineAutosave(form, persist, !!inline && !!skillsToEdit);

  const onSubmit = (data: z.infer<typeof AddSkillsFormSchema>) => {
    startTransition(async () => {
      const res = await persist(data);

      if (!res.success) {
        toastError(res.message);
      } else {
        form.reset();
        setDialogOpen(false);
        toastSuccess(isEditing ? t("skills.updated") : t("skills.added"));
      }
    });
  };

  return (
    <FormShell
      inline={inline}
      open={dialogOpen}
      onOpenChange={setDialogOpen}
      title={isEditing ? t("skills.editTitle") : t("skills.addTitle")}
      description={t("skills.description")}
      dialogClassName="max-h-[85vh] md:max-w-[40rem] overflow-y-auto"
    >
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex flex-col gap-4 p-2"
          >
            <FormField
              control={form.control}
              name="sectionTitle"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("skills.heading")}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder={t("skills.headingPlaceholder")}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <hr />

            <div className="flex flex-col gap-3">
              {fields.map((field, index) => (
                <div
                  key={field.id}
                  className="border rounded-md p-3 flex flex-col gap-2"
                >
                  <div className="flex items-center gap-2">
                    <FormField
                      control={form.control}
                      name={`categories.${index}.label`}
                      render={({ field: f }) => (
                        <FormItem className="flex-1">
                          <FormControl>
                            <Input
                              {...f}
                              placeholder={t("skills.categoryPlaceholder")}
                              className="uppercase text-xs font-medium"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    {fields.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="shrink-0"
                        onClick={() => remove(index)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <FormField
                    control={form.control}
                    name={`categories.${index}.tagIds`}
                    render={({ field: f }) => (
                      <FormItem>
                        <FormControl>
                          <TagInput
                            availableTags={allTags}
                            selectedTagIds={f.value}
                            onChange={f.onChange}
                            max={APP_CONSTANTS.MAX_SKILLS_PER_CATEGORY}
                            placeholder={t("skills.skillPlaceholder")}
                            onTagCreated={handleTagCreated}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              ))}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={fields.length >= APP_CONSTANTS.MAX_SKILL_CATEGORIES}
              onClick={() => append({ label: "", tagIds: [] })}
            >
              <PlusCircle className="h-4 w-4 mr-2" />
              {t("skills.addCategory")}
            </Button>

            {inline ? (
              <FormShellFooter
                inline
                autosave={autosave}
                onCancel={() => setDialogOpen(false)}
                isPending={isPending}
                saveDisabled={false}
              />
            ) : (
            <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  {t("buttons.cancel")}
                </Button>
                <Button type="submit" disabled={isPending}>
                  {t("buttons.save")}
                  {isPending && <Loader className="h-4 w-4 shrink-0 spinner ml-2" />}
                </Button>
              </DialogFooter>
            )}
          </form>
        </Form>
    </FormShell>
  );
}

export default AddSkills;
