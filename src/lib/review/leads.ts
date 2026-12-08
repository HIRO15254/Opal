// Standard lead agreements (SAYC), as functions of a suit holding. They check the user's own
// leads and turn a hidden hand's lead into what that hand can hold. Ranks run high to low.

export const ORDER = "AKQJT98765432";

const touching = (a: string, b: string) => ORDER.indexOf(b) - ORDER.indexOf(a) === 1;
const honor = (r: string) => ORDER.indexOf(r) <= 4; // ten or higher

/** The agreed card to lead from a holding, once the suit is chosen. */
export function leadFrom(holding: string, suitContract: boolean): string {
  const [a, b, c] = holding;
  if (holding.length <= 2) {
    return a;
  }
  // Top of touching honors. From four or more against notrump the third card must back them up.
  const backed = holding.length === 3 || ORDER.indexOf(c) - ORDER.indexOf(b) <= 2;
  if (honor(a) && touching(a, b) && (suitContract || backed)) {
    return a;
  }
  // Top of an interior sequence: AQJ, KJT, AJT, KT9.
  if (honor(a) && honor(b) && touching(b, c)) {
    return b;
  }
  if (holding.length === 3) {
    // Low from an honor; from three low cards, low against a suit and high against notrump.
    return honor(a) || suitContract ? c : a;
  }
  // Fourth best with an honor, second highest without.
  return honor(a) ? holding[3] : b;
}

/** The agreed card when returning partner's suit: top of two left, else the original fourth best. */
export const returnFrom = (left: string) => (left.length <= 2 ? left[0] : left[2]);
