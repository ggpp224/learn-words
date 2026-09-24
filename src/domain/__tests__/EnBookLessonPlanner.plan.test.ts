import { describe, expect, it } from 'vitest'
import {
  findLessonPagePaths,
  inferEnBookMeta,
  planEnBookLessons,
} from '@/domain/EnBookLessonPlanner'

describe('EnBookLessonPlanner', () => {
  it('infers grade and term from folder name', () => {
    expect(inferEnBookMeta('英语_三年级上册')).toEqual({
      grade: 3,
      term: 1,
      bookTitle: '英语_三年级上册',
    })
    expect(inferEnBookMeta('英语_四年级下册')).toMatchObject({
      grade: 4,
      term: 2,
    })
  })

  it('groups Unit/Lesson images and skips non-lesson folders', () => {
    const plans = planEnBookLessons([
      {
        path: '/book/Unit 1 Family/Lesson 1 Two families/a_007.jpg',
        relativeParts: [
          'Unit 1 Family',
          'Lesson 1 Two families',
          'a_007.jpg',
        ],
      },
      {
        path: '/book/Unit 1 Family/Lesson 1 Two families/a_006.jpg',
        relativeParts: [
          'Unit 1 Family',
          'Lesson 1 Two families',
          'a_006.jpg',
        ],
      },
      {
        path: '/book/Unit 1 Family/STORY TIME/s_016.jpg',
        relativeParts: ['Unit 1 Family', 'STORY TIME', 's_016.jpg'],
      },
      {
        path: '/book/CONTENTS/c_001.jpg',
        relativeParts: ['CONTENTS', 'c_001.jpg'],
      },
      {
        path: '/book/Unit 2 Going to school/Lesson 2 A beautiful school/b.jpg',
        relativeParts: [
          'Unit 2 Going to school',
          'Lesson 2 A beautiful school',
          'b.jpg',
        ],
      },
    ])

    expect(plans).toHaveLength(2)
    expect(plans[0]).toMatchObject({
      title: 'Lesson 1 Two families',
      unit: 1,
      unitTitle: 'Family',
      lesson: 1,
    })
    expect(plans[0]!.imagePaths[0]).toContain('a_006.jpg')
    expect(plans[1]).toMatchObject({
      unit: 2,
      lesson: 2,
      title: 'Lesson 2 A beautiful school',
    })
  })

  it('finds page paths by unit and lesson', () => {
    const plans = planEnBookLessons([
      {
        path: '/book/Unit 1 Family/Lesson 1 Two families/a.jpg',
        relativeParts: [
          'Unit 1 Family',
          'Lesson 1 Two families',
          'a.jpg',
        ],
      },
      {
        path: '/book/Unit 2 Going to school/Lesson 2 A beautiful school/b.jpg',
        relativeParts: [
          'Unit 2 Going to school',
          'Lesson 2 A beautiful school',
          'b.jpg',
        ],
      },
    ])
    expect(findLessonPagePaths(plans, 1, 1)).toEqual([
      '/book/Unit 1 Family/Lesson 1 Two families/a.jpg',
    ])
    expect(findLessonPagePaths(plans, 9, 1)).toEqual([])
  })
})
