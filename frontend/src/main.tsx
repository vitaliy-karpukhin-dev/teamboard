import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/cyrillic-400.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<App />);
