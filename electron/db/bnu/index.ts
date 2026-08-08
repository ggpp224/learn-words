import { GRADE3_TERM1, GRADE3_TERM2 } from './grade3'
import { GRADE4_TERM1, GRADE4_TERM2 } from './grade4'
import { GRADE5_TERM1, GRADE5_TERM2 } from './grade5'
import { GRADE6_TERM1, GRADE6_TERM2 } from './grade6'
import type { BnuWordSeed } from './types'

export const BNU_WORDBOOK_NAME = '北师大版小学英语（三年级起点）'

/** Expected minimum size so incomplete installs can be backfilled. */
export const BNU_EXPECTED_MIN_COUNT = 400

export const BNU_PRIMARY_WORDS: BnuWordSeed[] = [
  ...GRADE3_TERM1,
  ...GRADE3_TERM2,
  ...GRADE4_TERM1,
  ...GRADE4_TERM2,
  ...GRADE5_TERM1,
  ...GRADE5_TERM2,
  ...GRADE6_TERM1,
  ...GRADE6_TERM2,
]
