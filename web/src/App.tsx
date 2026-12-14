import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { MotionConfig } from "motion/react";
import CommandPalette from "./components/CommandPalette";
import ErrorBoundary from "./components/ErrorBoundary";
import Shell from "./components/Shell";
import ComingSoon from "./pages/ComingSoon";
import CommandPage from "./pages/CommandPage";
import LogPage from "./pages/LogPage";
import MatchesPage from "./pages/MatchesPage";
import RecordsPage from "./pages/RecordsPage";

export default function App() {
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <ErrorBoundary>
            <Routes>
              <Route
                element={<Shell onOpenPalette={() => setPaletteOpen(true)} />}
              >
                <Route path="/" element={<CommandPage />} />
                <Route path="/matches" element={<MatchesPage />} />
                <Route path="/log" element={<LogPage />} />
                <Route path="/records" element={<RecordsPage />} />
                <Route path="*" element={<ComingSoon title="Page not found" />} />
              </Route>
            </Routes>
            <CommandPalette
              open={paletteOpen}
              onClose={() => setPaletteOpen(false)}
            />
          </ErrorBoundary>
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  );
}
