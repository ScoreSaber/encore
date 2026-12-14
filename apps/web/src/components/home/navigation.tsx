import { useEffect, useState } from "react";

import { ChevronDown } from "lucide-react";
import { Link } from "react-router";

import encoreLogoUrl from "../../../../../assets/logo.svg?url";

import { DownloadButton } from "@/components/download-button";
import { GitHubIcon } from "@/components/github-icon";

export function HomeNavigation() {
  const [featureButtonVisible, setFeatureButtonVisible] = useState(true);
  const [navVisible, setNavVisible] = useState(false);

  useEffect(() => {
    if (window.scrollY > 0) {
      setFeatureButtonVisible(false);
      return;
    }

    const hideFeatureButton = () => setFeatureButtonVisible(false);
    window.addEventListener("scroll", hideFeatureButton, {
      passive: true,
      once: true,
    });
    return () => window.removeEventListener("scroll", hideFeatureButton);
  }, []);

  useEffect(() => {
    const heroActions = document.getElementById("hero-actions");
    if (!heroActions) return;

    const observer = new IntersectionObserver(([entry]) => {
      setNavVisible(!entry.isIntersecting && entry.boundingClientRect.bottom < 0);
    });

    observer.observe(heroActions);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <nav
        className={`bg-surface fixed inset-x-0 top-0 z-50 border-b border-white/10 transition-opacity duration-300 motion-reduce:transition-none ${
          navVisible ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-label="Homepage"
        aria-hidden={!navVisible}
        inert={!navVisible}
      >
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-7 px-6 sm:px-10">
          <a
            className="font-pixel tracking-display relative inline-flex items-center gap-2 text-xl font-medium"
            href="#top"
          >
            <img className="size-6" src={encoreLogoUrl} width={24} height={24} alt="" />
            <span className="relative -translate-y-0.5">
              Encore
              <span className="text-3xs absolute bottom-[-0.35rem] left-0 font-sans leading-none font-medium tracking-normal whitespace-nowrap text-white/25">
                by ScoreSaber
              </span>
            </span>
          </a>
          <div className="hidden items-center gap-6 text-sm text-white/45 sm:flex">
            <a className="hidden transition hover:text-white min-[877px]:inline" href="#features">
              Features
            </a>
            <a className="transition hover:text-white" href="#faq">
              FAQ
            </a>
            <Link className="transition hover:text-white" to="/docs">
              Docs
            </Link>
          </div>
          <div className="sm:text-ui ml-auto flex items-center gap-4 text-xs">
            <a
              className="hidden items-center gap-1.5 text-white/45 transition hover:text-white md:flex"
              href="https://github.com/ScoreSaber/encore"
              target="_blank"
              rel="noreferrer"
            >
              <GitHubIcon className="size-3.5" />
              GitHub
            </a>
            <div className="hidden min-[877px]:block">
              <DownloadButton />
            </div>
          </div>
        </div>
      </nav>

      <a
        className={`bg-panel/90 shadow-float hover:bg-surface-alt fixed right-5 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-40 grid size-11 cursor-pointer place-items-center rounded-full border border-white/15 text-white/65 no-underline backdrop-blur-md transition duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:text-white focus-visible:border-white/35 focus-visible:text-white focus-visible:outline-none motion-reduce:transition-none max-[876px]:hidden sm:right-8 sm:bottom-[calc(2rem+env(safe-area-inset-bottom))] ${
          featureButtonVisible ? "opacity-100" : "pointer-events-none translate-y-1 opacity-0"
        }`}
        href="#features"
        aria-label="View features"
        aria-hidden={!featureButtonVisible}
        inert={!featureButtonVisible}
        onClick={() => setFeatureButtonVisible(false)}
      >
        <ChevronDown className="size-5" aria-hidden="true" />
      </a>
    </>
  );
}
