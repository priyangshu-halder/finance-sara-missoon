/**
 * Isolated DOM print helper for receipts, certificates, and field sheets.
 *
 * Printing directly from a modal nested inside a fixed/overflow-hidden dashboard
 * shell causes Chromium/Firefox print engines to clip content or output blank pages.
 * Cloning the target element into a dedicated same-origin iframe preserves all
 * Tailwind styles, print utilities, images, and multi-page pagination cleanly.
 */

const PRINT_IFRAME_ID = "app-isolated-print-frame";

function syncFormControlState(source: Element, clone: Element): void {
  const srcInputs = source.querySelectorAll("input, textarea, select");
  const cloneInputs = clone.querySelectorAll("input, textarea, select");

  srcInputs.forEach((srcEl, index) => {
    const cloneEl = cloneInputs[index];
    if (!cloneEl) return;

    if (srcEl instanceof HTMLInputElement && cloneEl instanceof HTMLInputElement) {
      if (srcEl.type === "checkbox" || srcEl.type === "radio") {
        cloneEl.checked = srcEl.checked;
        if (srcEl.checked) {
          cloneEl.setAttribute("checked", "checked");
        } else {
          cloneEl.removeAttribute("checked");
        }
      } else {
        cloneEl.value = srcEl.value;
        cloneEl.setAttribute("value", srcEl.value);
      }
    } else if (srcEl instanceof HTMLTextAreaElement && cloneEl instanceof HTMLTextAreaElement) {
      cloneEl.value = srcEl.value;
      cloneEl.textContent = srcEl.value;
    } else if (srcEl instanceof HTMLSelectElement && cloneEl instanceof HTMLSelectElement) {
      cloneEl.selectedIndex = srcEl.selectedIndex;
    }
  });
}

function waitForStylesAndImages(doc: Document, timeoutMs = 2500): Promise<void> {
  const pending: Promise<void>[] = [];

  const links = Array.from(doc.querySelectorAll('link[rel="stylesheet"]'));
  for (const link of links) {
    const el = link as HTMLLinkElement;
    if (el.sheet) continue;
    pending.push(
      new Promise<void>((resolve) => {
        el.addEventListener("load", () => resolve(), { once: true });
        el.addEventListener("error", () => resolve(), { once: true });
      })
    );
  }

  const images = Array.from(doc.querySelectorAll("img"));
  for (const img of images) {
    if (img.complete) continue;
    pending.push(
      new Promise<void>((resolve) => {
        img.addEventListener("load", () => resolve(), { once: true });
        img.addEventListener("error", () => resolve(), { once: true });
      })
    );
  }

  if (pending.length === 0) {
    return Promise.resolve();
  }

  return Promise.race([
    Promise.all(pending).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

/**
 * Prints the DOM element with the given id in an isolated iframe.
 * Falls back to window.print() if the element or iframe is unavailable.
 */
export async function printElementById(elementId: string, documentTitle?: string): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  const target = document.getElementById(elementId);
  if (!target) {
    window.print();
    return;
  }

  // Replace any previous print frame so stale nodes never accumulate
  const previousFrame = document.getElementById(PRINT_IFRAME_ID);
  if (previousFrame) {
    previousFrame.remove();
  }

  const iframe = document.createElement("iframe");
  iframe.id = PRINT_IFRAME_ID;
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.left = "-99999px";
  iframe.style.top = "0";
  iframe.style.width = "210mm";
  iframe.style.height = "297mm";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument;
  const iframeWin = iframe.contentWindow;
  if (!iframeDoc || !iframeWin) {
    iframe.remove();
    window.print();
    return;
  }

  // Build document cleanly with DOM APIs (no raw HTML string interpolation)
  const htmlEl = iframeDoc.documentElement;
  htmlEl.lang = document.documentElement.lang || "en";

  const head = iframeDoc.head;
  head.textContent = "";

  const charset = iframeDoc.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  head.appendChild(charset);

  const base = iframeDoc.createElement("base");
  base.href = `${window.location.origin}/`;
  head.appendChild(base);

  if (documentTitle) {
    const titleEl = iframeDoc.createElement("title");
    titleEl.textContent = documentTitle;
    head.appendChild(titleEl);
  }

  // Copy all active stylesheets and inline style tags from the parent document
  const styleNodes = document.head.querySelectorAll('link[rel="stylesheet"], style');
  styleNodes.forEach((node) => {
    head.appendChild(iframeDoc.importNode(node, true));
  });

  // Override body/print sizing inside the isolated iframe so content is always visible
  // and paginates naturally without clipping or blank pages.
  const isolationStyle = iframeDoc.createElement("style");
  isolationStyle.textContent = `
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      height: auto !important;
      min-height: 0 !important;
      width: 100% !important;
      overflow: visible !important;
      background: #ffffff !important;
      color: #0f172a !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body.print-isolated * {
      visibility: visible !important;
    }
    body.print-isolated #${elementId} {
      position: static !important;
      left: auto !important;
      top: auto !important;
      transform: none !important;
      max-height: none !important;
      overflow: visible !important;
    }
  `;
  head.appendChild(isolationStyle);

  const body = iframeDoc.body;
  body.textContent = "";
  body.className = "print-isolated bg-white text-slate-900 antialiased";

  const clonedTarget = iframeDoc.importNode(target, true);
  syncFormControlState(target, clonedTarget);
  body.appendChild(clonedTarget);

  await waitForStylesAndImages(iframeDoc);

  // Give the browser one animation frame to finish layout/paint before opening print dialog
  await new Promise<void>((resolve) => {
    iframeWin.requestAnimationFrame(() => {
      iframeWin.requestAnimationFrame(() => resolve());
    });
  });

  iframeWin.focus();
  iframeWin.print();
}
