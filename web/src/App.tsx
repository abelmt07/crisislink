import { useCallback, useEffect, useState } from "react";
import { Route, Routes } from "react-router-dom";
import Shell from "./components/Shell";
import CommandPalette from "./components/CommandPalette";
import ErrorBoundary from "./components/ErrorBoundary";
import CommandPage from "./pages/CommandPage";
import MatchesPage from "./pages/MatchesPage";
import LogPage from "./pages/LogPage";
import RecordsPage from "./pages/RecordsPage";
import ComingSoon from "./pages/ComingSoon";

export default function App() {
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  return (
    <ErrorBoundary>
      <Routes>
        <Route element={<Shell onOpenPalette={openPalette} />}>
          <Route index element={<CommandPage />} />
          <Route path="matches" element={<MatchesPage />} />
          <Route path="log" element={<LogPage />} />
          <Route path="records" element={<RecordsPage />} />
          <Route path="*" element={<ComingSoon title="Not found" />} />
        </Route>
      </Routes>
      <CommandPalette open={paletteOpen} onClose={closePalette} />
    </ErrorBoundary>
  );
}
