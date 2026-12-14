{
  lib,
  pkgs,
  encore,
  electron,
}:
pkgs.mkShell {
  # automatically pulls nativeBuildInputs + buildInputs
  inputsFrom = [ encore ];

  # needed for running pnpm install / pnpm dev in the shell
  env = lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
    ELECTRON_SKIP_BINARY_DOWNLOAD = "1";
    ELECTRON_OVERRIDE_DIST_PATH = "${electron}/bin";
  };
}
