import type { LinksFunction, MetaFunction } from "react-router";

import encoreAppUrl from "../../../../assets/encore-app.webp?url";
import encoreLogoUrl from "../../../../assets/logo.svg?url";

import { BeatSaberBackground } from "@/components/beat-saber-background";
import { DownloadButton } from "@/components/download-button";
import { GitHubIcon } from "@/components/github-icon";
import { HomeNavigation } from "@/components/home/navigation";
import { HomeFooter, HomeSections } from "@/components/home/sections";

const socialPreviewUrl = "https://encore.scoresaber.com/social-preview.png?v=4";

export const links: LinksFunction = () => [
  { rel: "canonical", href: "https://encore.scoresaber.com/" },
];

export const meta: MetaFunction = () => [
  { title: "Encore" },
  { property: "og:type", content: "website" },
  { property: "og:url", content: "https://encore.scoresaber.com/" },
  { property: "og:title", content: "Encore" },
  { property: "og:image", content: socialPreviewUrl },
  { property: "og:image:type", content: "image/png" },
  { property: "og:image:width", content: "1200" },
  { property: "og:image:height", content: "630" },
  { property: "og:image:alt", content: "Encore" },
  { name: "twitter:card", content: "summary_large_image" },
  { name: "twitter:title", content: "Encore" },
  { name: "twitter:image", content: socialPreviewUrl },
  { name: "twitter:image:alt", content: "Encore" },
];

export default function Home() {
  return (
    <>
      <HomeNavigation />
      <main>
        <div
          id="top"
          className="px-hero-x py-hero-y min-[877px]:pb-hero-bottom relative isolate grid h-svh place-items-center overflow-hidden max-[540px]:px-5 max-[540px]:py-9 min-[877px]:items-end"
        >
          <BeatSaberBackground />

          <section
            className="@container w-full max-w-[1280px] min-[877px]:w-[min(74.32vw,124.45svh)]! min-[877px]:max-w-none! min-[877px]:[--spacing:max(0.25rem,0.3125cqw)]"
            aria-labelledby="hero-title"
          >
            <div className="pl-hero-inset relative z-20 flex w-full translate-y-1.5 items-end justify-between pr-4 max-[1100px]:flex-col max-[1100px]:items-center max-[1100px]:px-0 min-[877px]:pl-7.5">
              <div className="gap-hero-gap relative flex min-w-0 translate-y-1.5 items-center justify-start max-[540px]:flex-col min-[877px]:gap-1.5">
                <img
                  className="aspect-square h-auto w-[clamp(96px,9vw,128px)] shrink-0 -translate-y-1.75 max-[540px]:w-[76px] min-[877px]:w-32"
                  src={encoreLogoUrl}
                  width={168}
                  height={168}
                  alt=""
                  fetchPriority="high"
                />
                <div className="min-w-0 max-[540px]:text-center">
                  <div className="relative inline-block">
                    <h1
                      id="hero-title"
                      className="font-pixel text-hero leading-hero max-[540px]:text-hero-mobile min-[877px]:text-hero-fluid m-0 font-medium tracking-tighter"
                    >
                      Encore
                    </h1>
                    <p className="text-foreground/32 min-[877px]:text-hero-caption absolute right-2 bottom-full m-0 translate-y-3 text-xs font-medium tracking-wide whitespace-nowrap">
                      by{" "}
                      <a
                        className="hover:text-scoresaber focus-visible:text-scoresaber cursor-pointer text-inherit no-underline transition-colors duration-150"
                        href="https://scoresaber.com"
                        target="_blank"
                        rel="noreferrer"
                      >
                        ScoreSaber
                      </a>
                    </p>
                  </div>
                  <p className="text-ui text-foreground/52 min-[877px]:text-hero-body mt-[7px] ml-[clamp(4px,0.2vw,5px)] font-medium tracking-wide whitespace-nowrap max-[540px]:ml-0 max-[540px]:whitespace-normal min-[877px]:mt-1.75 min-[877px]:ml-1.25">
                    A modern companion for Beat Saber
                  </p>
                </div>
              </div>

              <div className="text-ui min-[877px]:text-hero-body flex items-end max-[1100px]:mt-5 max-[1100px]:items-center">
                <div id="hero-actions" className="group flex flex-wrap justify-center gap-2.5">
                  <DownloadButton />
                  <div className="flex items-center gap-2.5">
                    <a
                      className="rounded-button text-background inline-flex min-h-8 items-center justify-center gap-2.25 border border-white bg-white px-3.25 font-semibold no-underline min-[877px]:group-has-[[data-install-command]]:px-2"
                      href="https://github.com/ScoreSaber/encore"
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open source"
                    >
                      <GitHubIcon className="size-4" />
                      <span className="min-[877px]:group-has-[[data-install-command]]:hidden">
                        Open source
                      </span>
                    </a>
                    <a
                      className="text-foreground/52 hover:text-foreground focus-visible:text-foreground inline-flex min-h-8 w-4.5 items-center justify-center bg-transparent p-0 font-bold no-underline transition-colors"
                      href="/docs"
                      aria-label="Documentation"
                    >
                      ?
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <div className="relative mt-[clamp(16px,1.5vw,24px)] translate-y-[clamp(0px,calc(1rem+(166.667svh_-_100vw)/2.5),calc(6.8svh_+_2rem))] scale-[1.015] max-[876px]:hidden min-[877px]:mt-6">
              <img
                className="shadow-screenshot block h-auto w-full"
                src={encoreAppUrl}
                width={1516}
                height={979}
                alt="Encore desktop app"
                fetchPriority="high"
              />
            </div>
          </section>

          <div
            className="hero-floor-fade pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[min(48vh,520px)] max-[876px]:hidden"
            aria-hidden="true"
          />
        </div>

        <HomeSections />
      </main>

      <HomeFooter />
    </>
  );
}
