// Lead agreements as functions of a suit holding: SAYC for the user's side, the French ones for
// Funbridge's robots in East-West. They check the user's own leads and turn a hidden hand's lead
// into what that hand can hold. Ranks run high to low.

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

/**
 * The card Funbridge's robots lead in East-West (the French Federation's rules): fourth best
 * against notrump, "pair-impair" (count) against a suit.
 */
export function frenchLeadFrom(holding: string, suitContract: boolean): string {
  const [a, b, c] = holding;
  const n = holding.length;
  if (n <= 2) {
    // The king from AK doubleton against a suit, so that partner does not wait for a third round.
    return suitContract && holding === "AK" ? "K" : a;
  }
  const backed = n === 3 || ORDER.indexOf(c) - ORDER.indexOf(b) <= 2;
  if (honor(a) && touching(a, b) && (suitContract || backed)) {
    return a;
  }
  if (honor(a) && honor(b) && touching(b, c)) {
    return b;
  }
  if (!suitContract) {
    // From three headed by an honor the middle card; from small cards the highest, or the second.
    if (n === 3) {
      return honor(a) ? b : a;
    }
    return honor(a) ? holding[3] : b;
  }
  if (n % 2 === 1) {
    return holding[n - 1];
  }
  // Four: third best with an honor, second without. Six or more: fifth with an honor, else third.
  if (n === 4) {
    return honor(a) ? c : b;
  }
  return honor(a) ? holding[4] : c;
}

/** The agreed card when returning partner's suit: top of two left, else the original fourth best. */
export const returnFrom = (left: string) => (left.length <= 2 ? left[0] : left[2]);
