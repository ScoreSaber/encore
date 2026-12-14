{
  description = "A lightweight desktop companion for managing Beat Saber installs, mods and other user generated content";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    nixpkgs-small.url = "github:NixOS/nixpkgs/nixos-unstable-small";
  };

  outputs =
    {
      self,
      nixpkgs,
      nixpkgs-small,
      ...
    }:
    let
      inherit (nixpkgs.lib) genAttrs;

      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];

      rev = self.shortRev or self.dirtyShortRev or "unknown";

      # TODO: remove once nodejs 26.15.0 is in nixos-unstable https://github.com/NixOS/nixpkgs/pull/599750
      pkgsSmall = pkgs: nixpkgs-small.legacyPackages.${pkgs.stdenv.hostPlatform.system};

      # share electron, nodejs and pnpm between package and devshell
      toolchain = pkgs: {
        electron = pkgs.electron_45;

        nodejs = (pkgsSmall pkgs).nodejs_26;

        # TODO: remove override once pnpm 12.28.0 issues are fixed; e.g. https://github.com/NixOS/nixpkgs/pull/569968
        pnpm =
          (pkgs.pnpm_12.override {
            # run pnpm on the same node
            nodejs-slim = (pkgsSmall pkgs).nodejs-slim_26;
            version = "12.28.0";
            srcHash = "sha256-EgKdmqkT0LPXb5rN8NGMTZiWjwNFoT88OBIyYFcVaWU=";
            cargoHash = "sha256-kETnyord1O/8WZS09HP40FamYSJGJxBmY7uGIBfHJaU=";
            cargoPatches = [ ];
          }).overrideAttrs
            (o: {
              buildInputs = o.buildInputs ++ [ pkgs.zstd ];
            });
      };

      forEachSystem =
        perSystem:
        genAttrs systems (
          system:
          let
            pkgs = nixpkgs.legacyPackages.${system};
          in
          perSystem { inherit pkgs system; }
        );
    in
    {
      formatter = forEachSystem ({ pkgs, ... }: pkgs.nixfmt-tree);

      overlays.default = final: prev: {
        encore = final.callPackage ./nix/package.nix (
          {
            inherit rev;
          }
          // toolchain final
        );
      };

      packages = forEachSystem (
        { pkgs, ... }:
        {
          default = pkgs.callPackage ./nix/package.nix (
            {
              inherit rev;
            }
            // toolchain pkgs
          );
        }
      );

      devShells = forEachSystem (
        { pkgs, system }:
        {
          default = pkgs.callPackage ./nix/devshell.nix {
            encore = self.packages.${system}.default;
            inherit (toolchain pkgs) electron;
          };
        }
      );
    };
}
