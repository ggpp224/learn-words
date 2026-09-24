export interface EnBookImageFile {
  /** Absolute or relative path for display / reading. */
  path: string
  /** Path segments under the book root, e.g. ["Unit 1 Family", "Lesson 1 Two families", "a.jpg"] */
  relativeParts: string[]
}

export interface EnBookLessonPlan {
  title: string
  unit: number
  unitTitle: string
  lesson: number
  imagePaths: string[]
}

export interface EnBookMeta {
  grade: number | null
  term: number | null
  bookTitle: string
}

const UNIT_RE = /^Unit\s+(\d+)\s+(.+)$/i
const LESSON_RE = /^Lesson\s+(\d+)\s+(.+)$/i
const IMAGE_RE = /\.(jpe?g|png|webp|gif)$/i

/**
 * Infer grade/term from a book folder name such as「英语_三年级上册」.
 */
export function inferEnBookMeta(folderName: string): EnBookMeta {
  const name = folderName.trim()
  const cnDigits: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
  }
  const cnMatch = /([一二三四五六])年级/.exec(name)
  const arMatch = /(\d)\s*年级/.exec(name)
  const grade = cnMatch
    ? (cnDigits[cnMatch[1]!] ?? null)
    : arMatch
      ? Number(arMatch[1])
      : null
  let term: number | null = null
  if (/上册/.test(name)) {
    term = 1
  } else if (/下册/.test(name)) {
    term = 2
  }
  return {
    grade,
    term,
    bookTitle: name || 'English book',
  }
}

/**
 * Group textbook page images into Lesson folders under Unit folders.
 * Skips CONTENTS / Word Bank / CLIL / STORY TIME / PROJECT etc.
 */
export function planEnBookLessons(files: EnBookImageFile[]): EnBookLessonPlan[] {
  const byKey = new Map<string, EnBookLessonPlan>()

  for (const file of files) {
    if (!IMAGE_RE.test(file.path) && !IMAGE_RE.test(file.relativeParts.at(-1) ?? '')) {
      continue
    }
    if (file.relativeParts.length < 3) {
      continue
    }
    const unitPart = file.relativeParts[0]!
    const lessonPart = file.relativeParts[1]!
    const unitMatch = UNIT_RE.exec(unitPart.trim())
    const lessonMatch = LESSON_RE.exec(lessonPart.trim())
    if (!unitMatch || !lessonMatch) {
      continue
    }
    const unit = Number(unitMatch[1])
    const unitTitle = unitMatch[2]!.trim()
    const lesson = Number(lessonMatch[1])
    const lessonTitle = lessonMatch[2]!.trim()
    const title = `Lesson ${lesson} ${lessonTitle}`
    const key = `${unit}:${lesson}:${title}`
    const existing = byKey.get(key)
    if (existing) {
      existing.imagePaths.push(file.path)
    } else {
      byKey.set(key, {
        title,
        unit,
        unitTitle,
        lesson,
        imagePaths: [file.path],
      })
    }
  }

  const plans = [...byKey.values()]
  for (const plan of plans) {
    plan.imagePaths.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  }
  plans.sort((a, b) => a.unit - b.unit || a.lesson - b.lesson)
  return plans
}

/**
 * Find image paths for a script's unit/lesson from planned book lessons.
 */
export function findLessonPagePaths(
  plans: EnBookLessonPlan[],
  unit: number | null | undefined,
  lesson: number | null | undefined,
): string[] {
  if (unit == null || lesson == null) {
    return []
  }
  const match = plans.find(
    (plan) => plan.unit === unit && plan.lesson === lesson,
  )
  return match?.imagePaths.slice() ?? []
}
