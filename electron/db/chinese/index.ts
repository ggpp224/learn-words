import { GRADE1_TERM1, GRADE1_TERM2 } from './grade1'
import { GRADE2_TERM1, GRADE2_TERM2 } from './grade2'
import { GRADE3_TERM1, GRADE3_TERM2 } from './grade3'
import { GRADE4_TERM1, GRADE4_TERM2 } from './grade4'
import { GRADE5_TERM1, GRADE5_TERM2 } from './grade5'
import { GRADE6_TERM1, GRADE6_TERM2 } from './grade6'
import type { ChineseWordSeed } from './types'

export const CHINESE_WORDBOOK_NAME = '小学语文：统编版'

/** Expected minimum size so incomplete installs can be backfilled. */
export const CHINESE_EXPECTED_MIN_COUNT = 300

export const CHINESE_PRIMARY_WORDS: ChineseWordSeed[] = [
  ...GRADE1_TERM1,
  ...GRADE1_TERM2,
  ...GRADE2_TERM1,
  ...GRADE2_TERM2,
  ...GRADE3_TERM1,
  ...GRADE3_TERM2,
  ...GRADE4_TERM1,
  ...GRADE4_TERM2,
  ...GRADE5_TERM1,
  ...GRADE5_TERM2,
  ...GRADE6_TERM1,
  ...GRADE6_TERM2,
]
