// What the app asks of the solver (solver.cc), as plain functions on numbers. The app's side of it
// is src/lib/review/tricks.ts.
#include "solver.cc"

#include "estimate.h"

// Where the position is written before a call and the answers are read after it.
static uint16_t in_hands[16];  // by seat (N, E, S, W) and suit (S, H, D, C): bit 0 is the ace
static int32_t in_trick[3];    // the cards played to the trick: suit * 16 + rank down from the ace
static int8_t out_tricks[64];  // by card: the tricks of the side to move; -1 where it is not legal

// What was found on one deal holds on every other with the same trumps, for a pattern names only
// the lengths and the high cards it needs. It is kept while it is small enough to be quick.
static void Keep(int trump) {
  static int kept = -1;
  const size_t most = 2 << 20;
  if (trump != kept ||
      VectorPool<Pattern>::Used() + common_bounds_cache.Used() + cutoff_cache.Used() > most)
    ClearCaches();
  kept = trump;
}


static Hands ReadHands() {
  Hands hands;
  for (int seat = 0; seat < NUM_SEATS; ++seat) {
    uint64_t bits = 0;
    for (int suit = 0; suit < NUM_SUITS; ++suit)
      bits |= uint64_t(in_hands[seat * 4 + suit]) << (SUIT_SPAN * suit);
    hands[(seat + 1) & 3] = Cards(bits);  // the solver counts from West
  }
  return hands;
}

extern "C" {
void* hands_at() { return in_hands; }
void* trick_at() { return in_trick; }
void* tricks_at() { return out_tricks; }

// Solves every legal card of the player to move, `played` cards after `leader` led to the trick.
// The hands are without the cards played. The search of the first card starts at `guess` tricks.
void solve_cards(int trump, int leader, int played, int guess) {
  Hands hands = ReadHands();
  const int first = (leader + 1) & 3;
  std::vector<int> trick;
  for (int i = 0; i < played; ++i) {
    hands[(first + i) & 3].Add(in_trick[i]);
    trick.push_back(in_trick[i]);
  }
  Keep(trump);
  const int mover = (first + played) & 3;
  const Cards hand = hands[mover], all = hands.all_cards();
  const int total = hand.Size();
  Cards legal = hand;
  if (played > 0 && hand.Suit(SuitOf(trick[0]))) legal = hand.Suit(SuitOf(trick[0]));
  memset(out_tricks, -1, sizeof(out_tricks));
  PlaySequence play(hands, trump, first, trick);
  int above = -1;
  guess = std::min(guess, total);
  for (int card : legal) {
    // The same as the card above it when no other hand holds one between them.
    const bool same = above >= 0 && SuitOf(above) == SuitOf(card) &&
                      all.Slice(above, card) == hand.Slice(above, card);
    if (!same) {
      const int ns_tricks = play.SolvePlay(card, IsNs(mover) ? guess : total - guess);
      guess = IsNs(mover) ? ns_tricks : total - ns_tricks;
    }
    out_tricks[card] = int8_t(guess);
    above = card;
  }
}

// The most tricks the side on lead takes.
int solve_lead(int trump, int leader, int guess) {
  const Hands hands = ReadHands();
  const int first = (leader + 1) & 3, total = hands.num_tricks();
  Keep(trump);
  guess = std::min(guess, total);
  MinMax min_max(hands, trump, first);
  const int ns_tricks =
      MemoryEnhancedTestDriver([&min_max](int beta) { return min_max.Search(beta); }, total,
                               IsNs(first) ? guess : total - guess);
  return IsNs(first) ? ns_tricks : total - ns_tricks;
}

// About what solve_lead answers, on a whole deal.
float estimate_lead(int trump, int leader) {
  const float tricks = estimate::Tricks(in_hands, trump, leader);
  return std::min(float(TOTAL_TRICKS), std::max(0.0f, tricks));
}
}
