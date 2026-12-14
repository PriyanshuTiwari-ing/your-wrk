"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type SubmitEvent } from "react";
import { createCaseStudyAction, updateCaseStudyAction } from "../admin/(protected)/case-studies/actions";
import { field, formText, label, primaryButton, secondaryButton } from "./styles";

export type CaseStudyFormValues = {
  slug: string;
  title: string;
  summary: string;
  visual: string;
  clientName: string;
  year: string;
  domain: string;
  role: string;
  isSample: boolean;
  displayOrder: string;
  techTags: string;
  context: string;
  architecture: string;
  result: string;
  metrics: { label: string; before: string; after: string }[];
  liveUrl: string;
  repoUrl: string;
  demoUrl: string;
};

type TextKey = { [K in keyof CaseStudyFormValues]: CaseStudyFormValues[K] extends string ? K : never }[keyof CaseStudyFormValues];

export const EMPTY_VALUES: CaseStudyFormValues = {
  slug: "",
  title: "",
  summary: "",
  visual: "pipeline",
  clientName: "",
  year: "",
  domain: "",
  role: "",
  isSample: false,
  displayOrder: "0",
  techTags: "",
  context: "",
  architecture: "",
  result: "",
  metrics: [],
  liveUrl: "",
  repoUrl: "",
  demoUrl: "",
};

type Props =
  | { mode: "create"; visuals: readonly string[] }
  | { mode: "edit"; id: string; version: number; values: CaseStudyFormValues; visuals: readonly string[] };

const blankToNull = (value: string): string | null => (value.trim() === "" ? null : value.trim());

/** The form's text fields as the validator's input. Blank optional fields are null, never an empty string. */
function toInput(values: CaseStudyFormValues) {
  const content: Record<string, unknown> = {};
  for (const key of ["context", "architecture", "result"] as const) {
    if (values[key].trim() !== "") content[key] = values[key].trim();
  }
  const metrics = values.metrics
    .filter((metric) => metric.label.trim() !== "" || metric.after.trim() !== "")
    .map((metric) => ({ label: metric.label.trim(), before: blankToNull(metric.before), after: metric.after.trim() }));
  if (metrics.length > 0) content["metrics"] = metrics;

  const year = values.year.trim() === "" ? null : Number(values.year);
  return {
    slug: values.slug.trim(),
    title: values.title.trim(),
    summary: values.summary.trim(),
    visual: values.visual,
    clientName: blankToNull(values.clientName),
    year,
    domain: blankToNull(values.domain),
    role: blankToNull(values.role),
    isSample: values.isSample,
    displayOrder: Number(values.displayOrder || "0"),
    techTags: values.techTags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    content,
    liveUrl: blankToNull(values.liveUrl),
    repoUrl: blankToNull(values.repoUrl),
    demoUrl: blankToNull(values.demoUrl),
  };
}

export function CaseStudyForm(props: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [metrics, setMetrics] = useState(props.mode === "edit" ? props.values.metrics : EMPTY_VALUES.metrics);
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const initial = props.mode === "edit" ? props.values : EMPTY_VALUES;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = (name: string) => formText(form, name);
    const values: CaseStudyFormValues = {
      slug: text("slug"),
      title: text("title"),
      summary: text("summary"),
      visual: text("visual"),
      clientName: text("clientName"),
      year: text("year"),
      domain: text("domain"),
      role: text("role"),
      isSample: new FormData(form).get("isSample") === "on",
      displayOrder: text("displayOrder"),
      techTags: text("techTags"),
      context: text("context"),
      architecture: text("architecture"),
      result: text("result"),
      metrics,
      liveUrl: text("liveUrl"),
      repoUrl: text("repoUrl"),
      demoUrl: text("demoUrl"),
    };
    const input = toInput(values);
    setMessage(null);
    setErrors({});
    startTransition(async () => {
      const result =
        props.mode === "create"
          ? await createCaseStudyAction(input)
          : await updateCaseStudyAction({ ...input, id: props.id, expectedVersion: props.version });
      if (!result.ok) {
        setMessage(result.error.message);
        setErrors(result.error.details ?? {});
        return;
      }
      if (props.mode === "create") router.replace(`/admin/case-studies/${result.data.id}`);
      else {
        setMessage("Saved.");
        router.refresh();
      }
    });
  }

  const error = (name: string) =>
    errors[name] ? (
      <span role="alert" className="tabular-meta text-meta text-ink">
        {errors[name]}
      </span>
    ) : null;
  const text = (name: TextKey, title: string, extra: { required?: boolean; maxLength: number; hint?: string }) => (
    <label className="flex flex-col gap-2">
      <span className={label}>{title}</span>
      <input
        name={name}
        type="text"
        required={extra.required ?? false}
        maxLength={extra.maxLength}
        defaultValue={initial[name]}
        autoComplete="off"
        className={field}
      />
      {extra.hint ? <span className="tabular-meta text-meta text-muted">{extra.hint}</span> : null}
      {error(name)}
    </label>
  );
  const area = (name: "context" | "architecture" | "result", title: string) => (
    <label className="flex flex-col gap-2">
      <span className={label}>{title}</span>
      <textarea name={name} rows={5} maxLength={5000} defaultValue={initial[name]} className={`${field} resize-y`} />
      {error(`content.${name}`)}
    </label>
  );

  return (
    <form onSubmit={submit} className="flex max-w-[44rem] flex-col gap-6" aria-busy={pending}>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {text("title", "Title", { required: true, maxLength: 160 })}
        {text("slug", "Slug", { required: true, maxLength: 80, hint: "Lower-case words joined by hyphens. It is the page's URL." })}
      </div>
      {text("summary", "Summary (the one-line outcome)", { required: true, maxLength: 300 })}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        <label className="flex flex-col gap-2">
          <span className={label}>Diagram</span>
          <select name="visual" defaultValue={initial.visual} className={field}>
            {props.visuals.map((visual) => (
              <option key={visual} value={visual}>
                {visual}
              </option>
            ))}
          </select>
        </label>
        {text("year", "Year", { maxLength: 4 })}
        {text("displayOrder", "Order", { maxLength: 5, hint: "Lower comes first." })}
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        {text("clientName", "Client", { maxLength: 120 })}
        {text("domain", "Domain", { maxLength: 80 })}
        {text("role", "Role", { maxLength: 120 })}
      </div>
      {text("techTags", "Tags", { maxLength: 800, hint: "Comma separated, up to 20." })}
      <label className="flex items-center gap-3">
        <input name="isSample" type="checkbox" defaultChecked={initial.isSample} className="size-5" />
        <span className={label}>Sample (shows a &quot;Sample&quot; tag, left out of structured data)</span>
      </label>

      <fieldset className="flex flex-col gap-6 border-t border-hairline pt-6">
        <legend className={label}>Page content (plain text)</legend>
        {area("context", "Context")}
        {area("architecture", "Architecture")}
        {area("result", "Result")}
        <div className="flex flex-col gap-4">
          <span className={label}>Metrics (up to 8)</span>
          {metrics.map((metric, index) => (
            <div key={index} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_8rem_8rem_auto]">
              {(["label", "before", "after"] as const).map((key) => (
                <label key={key} className="flex flex-col gap-1">
                  <span className="tabular-meta text-meta text-muted">{key}</span>
                  <input
                    type="text"
                    maxLength={key === "label" ? 60 : 40}
                    value={metric[key]}
                    onChange={(event) => { setMetrics((all) => all.map((m, i) => (i === index ? { ...m, [key]: event.target.value } : m))); }
                    }
                    className={field}
                  />
                </label>
              ))}
              <button type="button" className={secondaryButton} onClick={() => { setMetrics((all) => all.filter((_, i) => i !== index)); }}>
                Remove
              </button>
            </div>
          ))}
          {error("content.metrics")}
          {metrics.length < 8 ? (
            <button
              type="button"
              className={`${secondaryButton} w-fit`}
              onClick={() => { setMetrics((all) => [...all, { label: "", before: "", after: "" }]); }}
            >
              Add a metric
            </button>
          ) : null}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-6 border-t border-hairline pt-6">
        <legend className={label}>Links (https only)</legend>
        {text("liveUrl", "Live", { maxLength: 2048 })}
        {text("repoUrl", "Repository", { maxLength: 2048 })}
        {text("demoUrl", "Demo", { maxLength: 2048 })}
      </fieldset>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : props.mode === "create" ? "Create draft" : "Save changes"}
        </button>
        <p role={message && message !== "Saved." ? "alert" : "status"} className="tabular-meta text-meta text-ink">
          {message}
        </p>
        {message?.includes("reload") ? (
          <button type="button" className="tabular-meta text-meta text-ink underline" onClick={() => { router.refresh(); }}>
            Reload
          </button>
        ) : null}
      </div>
    </form>
  );
}
