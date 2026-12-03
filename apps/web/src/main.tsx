import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "./lib/query-cache";
import { legacyDestination } from "./lib/routes";
import { SessionEvents } from "./app/session";
import { AppRouter } from "./app/router";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Không tìm thấy phần tử root của UniPlan.");

const legacy = legacyDestination(window.location.hash);
if (legacy) window.history.replaceState(null, "", legacy);
const client = createQueryClient();
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <SessionEvents>
          <AppRouter />
        </SessionEvents>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
