import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/doto/wght.css";
import "@/obsidianui/analytics-dashboard.css";
import "@/dashboard/extra.css";
import "./popup.css";
import { Popup } from "./Popup";

createRoot(document.getElementById("root")!).render(<Popup />);
