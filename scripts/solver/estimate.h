// About how many tricks the side on lead takes on a whole deal, from a small neural network
// (net.bin, made by net-deals.ts and net.py from deals solved). It is off by about half a trick,
// but takes a microsecond: the app corrects the few deals it solves with the estimates of many.
#include <wasm_simd128.h>

namespace estimate {

// The inputs that are on: each card, by suit (trumps first), hand (from the leader on) and rank
// from the ace down; and one for notrump.
constexpr int CARDS = 208, INPUTS = CARDS + 1, FIRST = 512, SECOND = 32;
constexpr float SCALE = 1.0f / 512;

struct Net {
  int16_t cards[INPUTS][FIRST];  // in units of SCALE
  float first[FIRST];
  float mix[FIRST][SECOND];
  float second[SECOND];
  float sum[SECOND];
  float base;
};
alignas(16) const unsigned char bytes[] = {
#embed "net.bin"
};
static_assert(sizeof(bytes) == sizeof(Net));

// `hands`: by seat and suit, bit 0 is the ace.
inline float Tricks(const uint16_t* hands, int trump, int leader) {
  const Net& n = *reinterpret_cast<const Net*>(bytes);
  alignas(16) int16_t on[FIRST] = {};
  const auto add = [&](int input) {
    for (int i = 0; i < FIRST; i += 8)
      wasm_v128_store(on + i, wasm_i16x8_add(wasm_v128_load(on + i),
                                             wasm_v128_load(n.cards[input] + i)));
  };
  if (trump == NOTRUMP) add(CARDS);
  for (int suit = 0; suit < 4; ++suit) {
    const int place = suit == trump ? 0 : trump != NOTRUMP && suit < trump ? suit + 1 : suit;
    for (int after = 0; after < 4; ++after)
      for (uint32_t held = hands[((leader + after) & 3) * 4 + suit]; held; held &= held - 1)
        add((place * 4 + after) * 13 + __builtin_ctz(held));
  }
  v128_t mixed[SECOND / 4];
  for (int j = 0; j < SECOND / 4; ++j) mixed[j] = wasm_v128_load(n.second + 4 * j);
  for (int i = 0; i < FIRST; ++i) {
    const float x = float(on[i]) * SCALE + n.first[i];
    if (x <= 0) continue;
    const v128_t by = wasm_f32x4_splat(x);
    for (int j = 0; j < SECOND / 4; ++j)
      mixed[j] = wasm_f32x4_add(mixed[j], wasm_f32x4_mul(by, wasm_v128_load(n.mix[i] + 4 * j)));
  }
  v128_t sum = wasm_f32x4_splat(0);
  for (int j = 0; j < SECOND / 4; ++j)
    sum = wasm_f32x4_add(sum, wasm_f32x4_mul(wasm_f32x4_max(mixed[j], wasm_f32x4_splat(0)),
                                             wasm_v128_load(n.sum + 4 * j)));
  return n.base + wasm_f32x4_extract_lane(sum, 0) + wasm_f32x4_extract_lane(sum, 1) +
         wasm_f32x4_extract_lane(sum, 2) + wasm_f32x4_extract_lane(sum, 3);
}

}  // namespace estimate
