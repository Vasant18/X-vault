import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource-variable/doto/wght.css";
import "@/styles/tailwind.css";
import "./app.css";
import "@/styles/overlays.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(<App />);
