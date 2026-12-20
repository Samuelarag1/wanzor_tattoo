import type { CollectionConfig } from "payload"

import { nobody, staffOrOwnStudent } from "./access/roles"

// Progreso de un alumno en una lección: una fila por (alumno, lección), que
// se actualiza con upsert desde features/learning/progress.ts. Sin FK a
// enrollments a propósito: si pierde y recupera el acceso, el progreso sigue.
export const LessonProgress: CollectionConfig = {
  slug: "lesson-progress",
  labels: { singular: "Progreso", plural: "Progreso de lecciones" },
  admin: {
    useAsTitle: "id",
    group: "Alumnos y ventas",
    defaultColumns: ["student", "lesson", "status", "maxPositionSeconds", "updatedAt"],
  },
  access: {
    read: staffOrOwnStudent("student"),
    // Solo el servidor escribe progreso (con las reglas de completitud).
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  indexes: [
    { fields: ["student", "lesson"], unique: true },
    { fields: ["student", "course", "status"] },
  ],
  fields: [
    { name: "student", label: "Alumno", type: "relationship", relationTo: "students", required: true },
    { name: "lesson", label: "Lección", type: "relationship", relationTo: "lessons", required: true },
    { name: "course", label: "Curso", type: "relationship", relationTo: "courses", required: true },
    {
      name: "status",
      label: "Estado",
      type: "select",
      required: true,
      defaultValue: "in_progress",
      options: [
        { label: "En curso", value: "in_progress" },
        { label: "Completada", value: "completed" },
      ],
    },
    { name: "lastPositionSeconds", label: "Última posición (s)", type: "number", required: true, defaultValue: 0, min: 0 },
    { name: "maxPositionSeconds", label: "Máximo visto (s)", type: "number", required: true, defaultValue: 0, min: 0 },
    { name: "completedAt", label: "Completada", type: "date" },
    {
      name: "completionSource",
      label: "Cómo se completó",
      type: "select",
      options: [
        { label: "Automático (90 % visto)", value: "auto" },
        { label: "Marcada por el alumno", value: "manual" },
      ],
    },
  ],
}
