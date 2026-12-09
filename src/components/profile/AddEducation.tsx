"use client";
import { FormShell, FormShellFooter } from "./form-shell/FormShell";
import { useInlineAutosave } from "./form-shell/useInlineAutosave";
import { AddEducationFormSchema } from "@/models/AddEductionForm.schema";
import { Education, ResumeSection } from "@/models/profile.model";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "../ui/form";
import { Input } from "../ui/input";
import { DatePicker } from "../DatePicker";
import { Switch } from "../ui/switch";
import TiptapEditor from "../TiptapEditor";
import { useCallback, useEffect, useState, useTransition, useRef } from "react";
import { toastSuccess, toastError } from "@/lib/toast";
import { Combobox } from "../ComboBox";
import { JobLocation } from "@/models/job.model";
import { addEducation, updateEducation } from "@/actions/profile.actions";
import { useTranslations } from "@/i18n/client";
import { getAllJobLocations } from "@/actions/jobLocation.actions";

type AddEducationProps = {
  // Edited in the page beside the live preview, saving by itself (R2b).
  inline?: boolean;
  resumeId: string | undefined;
  sectionId: string | undefined;
  dialogOpen: boolean;
  setDialogOpen: (e: boolean) => void;
  educationToEdit?: ResumeSection;
};

function AddEducation({
  resumeId,
  sectionId,
  dialogOpen,
  setDialogOpen,
  educationToEdit,
  inline,
}: AddEducationProps) {
  const t = useTranslations("profile");
  const pageTitle = educationToEdit
    ? t("education.editTitle")
    : t("education.addTitle");
  const pageDescription = educationToEdit
    ? t("education.editDescription")
    : t("education.addDescription");
  const [isPending, startTransition] = useTransition();
  const [locations, setLocations] = useState<JobLocation[]>([]);

  const getLocationData = useCallback(async () => {
    const _locations = await getAllJobLocations();
    setLocations(_locations);
  }, []);

  const form = useForm<z.infer<typeof AddEducationFormSchema>>({
    resolver: zodResolver(AddEducationFormSchema),
    defaultValues: {
      resumeId,
      sectionId,
      degreeCompleted: true,
      sectionTitle: "",
      institution: "",
      degree: "",
      fieldOfStudy: "",
    },
  });

  const { watch, reset, formState, resetField } = form;

  const degreeCompletedValue = watch("degreeCompleted");

  const seeded = useRef(false);
  useEffect(() => {
    if (!dialogOpen) return;
    // In the page the form is seeded once: a save refreshes the resume, and
    // seeding again would overwrite what is being typed.
    if (inline) {
      if (seeded.current) return;
      seeded.current = true;
    }
    getLocationData();
    if (educationToEdit) {
      const education: Education = educationToEdit?.educations?.at(0)!;
      reset(
        {
          id: education?.id,
          institution: education?.institution,
          degree: education?.degree,
          fieldOfStudy: education?.fieldOfStudy,
          location: education?.location.id,
          startDate: education?.startDate,
          endDate: education?.endDate,
          description: education?.description,
          degreeCompleted: !!education?.endDate,
        },
        { keepDefaultValues: true },
      );
    } else {
      reset(
        {
          resumeId,
          sectionId,
          sectionTitle: "",
          institution: "",
          degree: "",
          fieldOfStudy: "",
        },
        { keepDefaultValues: true },
      );
    }
  }, [inline, 
    dialogOpen,
    getLocationData,
    educationToEdit,
    resumeId,
    sectionId,
    reset,
  ]);

  const onDegreeCompleted = (completed: boolean) => {
    if (completed) {
      resetField("endDate");
    }
  };

  const persist = (data: z.infer<typeof AddEducationFormSchema>) =>
    educationToEdit?.educations?.length ? updateEducation(data) : addEducation(data);
  const autosave = useInlineAutosave(form, persist, !!inline && !!educationToEdit);

  const onSubmit = (data: z.infer<typeof AddEducationFormSchema>) => {
    startTransition(async () => {
      const res = await persist(data);
      if (!res.success) {
        toastError(res.message);
      } else {
        reset();
        setDialogOpen(false);
        toastSuccess(
          educationToEdit ? t("education.updated") : t("education.added"),
        );
      }
    });
  };

  const closeDialog = () => setDialogOpen(false);

  return (
    <FormShell
      inline={inline}
      open={dialogOpen}
      onOpenChange={setDialogOpen}
      title={pageTitle}
      description={pageDescription}
      dialogClassName="h-full md:h-[85%] lg:max-h-screen md:max-w-[40rem] overflow-y-scroll"
    >
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid grid-cols-1 md:grid-cols-2 gap-4 p-2"
          >
            {/* SECTION TITLE */}
            {!sectionId && (
              <>
                <div className="md:col-span-2">
                  <FormField
                    control={form.control}
                    name="sectionTitle"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("sections.sectionTitle")}</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder={t("education.sectionTitlePlaceholder")}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <hr className="md:col-span-2" />
              </>
            )}

            {/* INSTITUTION */}
            <div>
              <FormField
                control={form.control}
                name="institution"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t("education.school")}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder={t("education.schoolPlaceholder")}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* LOCATION */}
            <div>
              <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t("education.location")}</FormLabel>
                    <FormControl>
                      <Combobox options={locations!} field={field} creatable />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* DEGREE */}
            <div>
              <FormField
                control={form.control}
                name="degree"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t("education.degree")}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder={t("education.degreePlaceholder")}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            {/* FIELD OF STUDY */}
            <div>
              <FormField
                control={form.control}
                name="fieldOfStudy"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t("education.fieldOfStudy")}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder={t("education.fieldOfStudyPlaceholder")}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* START DATE */}
            <div className="flex flex-col">
              <FormField
                control={form.control}
                name="startDate"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t("education.startDate")}</FormLabel>
                    <DatePicker
                      field={field}
                      presets={false}
                      isEnabled={true}
                      captionLayout={true}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* END DATE */}
            <div className="flex flex-col">
              <FormField
                control={form.control}
                name="endDate"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t("education.endDate")}</FormLabel>
                    <DatePicker
                      field={field}
                      presets={false}
                      isEnabled={degreeCompletedValue!}
                      captionLayout={true}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* CURRENT STUDY */}
            <div className="flex items-center">
              <FormField
                control={form.control}
                name="degreeCompleted"
                render={({ field }) => (
                  <FormItem className="flex flex-row">
                    <Switch
                      checked={field.value}
                      onCheckedChange={(c) => {
                        field.onChange(c);
                        onDegreeCompleted(c);
                      }}
                    />
                    <FormLabel className="flex items-center ml-4 mb-2">
                      {field.value
                        ? t("education.degreeCompleted")
                        : t("education.currentlyStudying")}
                    </FormLabel>

                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* DESCRIPTION */}
            <div className="md:col-span-2">
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t("education.description")}</FormLabel>
                    <FormControl>
                      <TiptapEditor field={field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormShellFooter
              inline={inline}
              autosave={autosave}
              onCancel={closeDialog}
              isPending={isPending}
              saveDisabled={!formState.isDirty}
            />
          </form>
        </Form>
    </FormShell>
  );
}

export default AddEducation;
