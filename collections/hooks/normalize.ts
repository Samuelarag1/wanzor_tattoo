import type { FieldHook } from "payload"

/** Emails siempre en minúsculas y sin espacios: la unicidad se evalúa sobre este valor. */
export const normalizeEmail: FieldHook = ({ value }) =>
  typeof value === "string" ? value.trim().toLowerCase() : value

/** Slugs en kebab-case ASCII. */
export const normalizeSlug: FieldHook = ({ value }) =>
  typeof value === "string"
    ? value
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")
    : value

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const validateSlug = (value: unknown) =>
  typeof value === "string" && SLUG_PATTERN.test(value) ? true : "Solo minúsculas, números y guiones (ej. higiene-y-materiales)."
