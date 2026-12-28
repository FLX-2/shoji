import ReactDOM from "react-dom/client";
import "@fontsource/hanken-grotesk/500.css";
import "@fontsource/geist-sans/400.css";
import "@fontsource/geist-sans/500.css";
import "@fontsource/geist-sans/600.css";
import "@fontsource/geist-mono/400.css";
import "../styles/tokens.css";
import "../styles/shared.css";
import "../styles/motion.css";
import "./phone.css";
import { Phone } from "./Phone";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(<Phone />);
