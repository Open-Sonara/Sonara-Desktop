import { useEffect, useRef } from "react";
import { EmptyState } from "@/components/ui";
import { AlbumPage } from "@/pages/album-page";
import { ArtistPage } from "@/pages/artist-page";
import { DownloadsPage } from "@/pages/downloads-page";
import { HistoryPage } from "@/pages/history-page";
import { HomePage } from "@/pages/home-page";
import { LibraryPage } from "@/pages/library-page";
import { LikedPage } from "@/pages/liked-page";
import { LyricsPage } from "@/pages/lyrics-page";
import { LYRICS_PATH } from "@/features/lyrics/lyrics-place";
import { MixPage } from "@/pages/mix-page";
import { PlaylistPage } from "@/pages/playlist-page";
import { SearchPage } from "@/pages/search-page";
import { SettingsPage } from "@/pages/settings-page";
import { matchPath, splitPath, useLocation } from "@/router";

function route(pathname: string) {
  if (pathname === "/") return <HomePage />;
  if (pathname === "/search") return <SearchPage />;
  if (pathname === "/library") return <LibraryPage />;
  if (pathname === "/liked") return <LikedPage />;
  if (pathname === "/downloads") return <DownloadsPage />;
  if (pathname === "/history") return <HistoryPage />;
  if (pathname === "/settings") return <SettingsPage />;
  if (pathname === LYRICS_PATH) return <LyricsPage />;
  let params = matchPath("/album/:id", pathname);
  if (params) return <AlbumPage key={params.id} id={params.id!} />;
  params = matchPath("/artist/:id", pathname);
  if (params) return <ArtistPage key={params.id} id={params.id!} />;
  params = matchPath("/playlist/:id", pathname);
  if (params) return <PlaylistPage key={params.id} id={params.id!} />;
  params = matchPath("/mix/:id", pathname);
  if (params) return <MixPage key={params.id} id={params.id!} />;
  return <EmptyState title="This page doesn’t exist" description="Use Home or Search to find your music." />;
}

/** The main panel: the current page, scrolled to the top whenever the page changes. */
export function Pages() {
  const location = useLocation();
  const { pathname } = splitPath(location);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [pathname]);
  return (
    <main ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto rounded-panel bg-panel" aria-label="Main">
      {route(pathname)}
    </main>
  );
}
