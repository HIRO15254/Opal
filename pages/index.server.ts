import { defineHead } from "void";

// トップページは、サイト名だけをタイトルにする（「%s | Void App」を付けない）
export const head = defineHead(() => ({
  title: "Void App",
  titleTemplate: "",
}));
