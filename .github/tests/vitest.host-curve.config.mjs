import { mergeConfig } from "vitest/config";
import base from "../../vitest.config.mjs";

export default mergeConfig(base, {
  test: { include: [".github/tests/host-curve-export.mjs"] },
});
