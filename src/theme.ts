import { Accordion, Button, createTheme, Paper, Table } from "@mantine/core";

// Mantine's own look with as little added as possible. Controls have no colour of their own
// (monochrome): colour is kept for the grades of the user's decisions and for the suits.
export const theme = createTheme({
  primaryColor: "monochrome",
  defaultRadius: "md",
  cursorType: "pointer",
  fontFamily:
    'Inter, "Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", sans-serif',
  headings: { fontWeight: "650" },
  components: {
    Paper: Paper.extend({ defaultProps: { withBorder: true, radius: "lg", p: "lg" } }),
    Button: Button.extend({ defaultProps: { fw: 600 } }),
    Table: Table.extend({ defaultProps: { verticalSpacing: 8, horizontalSpacing: "xs" } }),
    Accordion: Accordion.extend({ defaultProps: { chevronIconSize: 14 } }),
  },
});
