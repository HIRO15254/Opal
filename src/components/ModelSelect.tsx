import { NativeSelect } from "@mantine/core";
import type { ModelId } from "../lib/claude-models";
import { MODEL_IDS, MODELS, reviewUsd, usdText } from "../lib/claude-models";

/** Which model writes a review, with what one board costs. */
export function ModelSelect({
  value,
  onChange,
}: {
  value: ModelId;
  onChange: (model: ModelId) => void;
}) {
  return (
    <NativeSelect
      aria-label="レビューを書くモデル"
      value={value}
      onChange={(e) => {
        const model = MODEL_IDS.find((id) => id === e.currentTarget.value);
        if (model) {
          onChange(model);
        }
      }}
      data={MODELS.map((m) => ({
        value: m.id,
        label: `${m.label}（1ボード約 ${usdText(reviewUsd(m.id))}）`,
      }))}
    />
  );
}
