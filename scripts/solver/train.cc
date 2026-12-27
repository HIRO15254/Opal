// Runs the solver on the kinds of positions the app has, so that the compiler sees what matters
// (build.sh). The deals are always the same.
#include "opal.cc"

int main() {
  std::mt19937 random(1);
  int sum = 0;
  for (int i = 0; i < 1200; ++i) {
    // Whole deals for the auctions, and fewer cards for the play.
    const int tricks = i % 8 == 0 ? 13 : 12 - int(random() % 9);
    int deck[TOTAL_CARDS];
    for (int c = 0; c < TOTAL_CARDS; ++c) deck[c] = c;
    for (int c = TOTAL_CARDS - 1; c > 0; --c) std::swap(deck[c], deck[random() % (c + 1)]);
    memset(in_hands, 0, sizeof(in_hands));
    for (int c = 0; c < 4 * tricks; ++c)
      in_hands[(c & 3) * 4 + deck[c] / 13] |= 1 << (deck[c] % 13);
    const int trump = int(random() % 5), leader = int(random() & 3);
    sum += solve_lead(trump, leader, tricks / 2);
    if (tricks < 12) {
      solve_cards(trump, leader, 0, tricks / 2);
      sum += out_tricks[0];
    }
  }
  printf("%d\n", sum);
}
