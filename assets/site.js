/* Pol de Santiago — vanilla enhancer for the pre-rendered static site.
   Replaces the React runtime with the handful of behaviours the page needs. */
(function () {
  "use strict";

  var onReady = function (fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  };

  onReady(function () {
    /* PostHog capture helper (no-op until the visitor consents) */
    var phTrack = function (ev, props) {
      if (window.posthog && posthog.capture) { try { posthog.capture(ev, props || {}); } catch (e) {} }
    };

    /* ---------- 1. Scroll reveal (.reveal -> .reveal.in) ----------
       Adds the fade-up class as each element scrolls into view. A plain
       scroll check is used instead of IntersectionObserver so that sections
       taller than the viewport reveal reliably. */
    var reveals = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
    var revealCheck = function () {
      var vh = window.innerHeight || document.documentElement.clientHeight;
      for (var i = 0; i < reveals.length; i++) {
        var el = reveals[i];
        if (el.classList.contains("in")) continue;
        var r = el.getBoundingClientRect();
        if (r.top < vh * 0.92 && r.bottom > 0) el.classList.add("in");
      }
    };
    revealCheck();
    window.addEventListener("scroll", revealCheck, { passive: true });
    window.addEventListener("resize", revealCheck);
    window.addEventListener("load", revealCheck);

    /* ---------- 2. Header background on scroll + floating CTA ---------- */
    var header = document.querySelector("header");
    var floatBtn = document.querySelector('button[aria-label="Reservar sesión"]');
    var contact = document.getElementById("contacto");
    var onScroll = function () {
      var y = window.scrollY || window.pageYOffset;
      if (header) {
        if (y > 24) {
          header.classList.add("bg-background/90", "backdrop-blur", "border-b", "border-border");
          header.classList.remove("bg-transparent");
        } else {
          header.classList.remove("bg-background/90", "backdrop-blur", "border-b", "border-border");
          header.classList.add("bg-transparent");
        }
      }
      if (floatBtn) {
        var show = y > 700;
        // keep hidden while the contact section is on screen
        if (contact) {
          var cr = contact.getBoundingClientRect();
          if (cr.top < window.innerHeight && cr.bottom > 0) show = false;
        }
        floatBtn.classList.toggle("translate-y-6", !show);
        floatBtn.classList.toggle("opacity-0", !show);
        floatBtn.classList.toggle("pointer-events-none", !show);
        floatBtn.setAttribute("aria-hidden", show ? "false" : "true");
        floatBtn.setAttribute("tabindex", show ? "0" : "-1");
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    if (floatBtn) floatBtn.addEventListener("click", function () {
      var t = document.getElementById("contacto");
      if (t) t.scrollIntoView({ behavior: "smooth" });
    });

    /* ---------- 2 bis. Marquesina de debajo del hero ----------
       La cinta se repite tantas veces como haga falta para cubrir el doble del
       ancho de la pantalla, y la animación desplaza exactamente el ancho de una
       copia. Así no quedan huecos ni en monitores ultrapanorámicos, y las frases
       mantienen siempre la misma separación. Se monta antes que el traductor
       para que las copias también se traduzcan. */
    (function () {
      var cinta = document.querySelector(".marquee");
      if (!cinta) return;
      var grupo = cinta.querySelector(".marquee-group");
      if (!grupo) return;
      while (cinta.children.length > 1) cinta.removeChild(cinta.lastChild);
      var ancho = grupo.getBoundingClientRect().width;
      if (!ancho) return;
      /* En escritorio se mide contra la pantalla por si luego maximiza la
         ventana. En móvil no: la ventana ya es la pantalla, y usar screen.width
         (que en algunos móviles devuelve el valor del escritorio o el de la
         pantalla girada) generaba copias de más y kilómetros de DOM. */
      var esMovil = window.innerWidth < 900;
      var refe = esMovil ? window.innerWidth : Math.max(window.innerWidth, screen.width || 0);
      var objetivo = refe * 2;
      var copias = Math.max(2, Math.ceil(objetivo / ancho));
      for (var i = 1; i < copias; i++) cinta.appendChild(grupo.cloneNode(true));
      cinta.style.setProperty("--mq-ancho", ancho + "px");
      cinta.style.animationDuration = Math.round(ancho / 30) + "s";
    })();

    /* ---------- 3. Mobile menu (panel is built here — SSR had none) ---------- */
    var menuBtn = document.querySelector('header button[aria-label="Menu"]');
    if (menuBtn) {
      var links = [
        ["#inicio", "Inicio"], ["#servicios", "Servicios"], ["#rtt", "Road to Thailand"],
        ["#about", "Sobre mí"], ["#gallery", "Galería"], ["#contacto", "Contacto"]
      ];
      var panel = document.createElement("div");
      panel.className = "lg:hidden fixed inset-x-0 top-[57px] z-40 origin-top border-b border-border bg-background/98 backdrop-blur px-4 py-4 transition-all duration-200";
      panel.style.display = "none";
      var inner = '<nav class="mx-auto flex max-w-7xl flex-col gap-1">';
      links.forEach(function (l) {
        inner += '<a href="' + l[0] + '" class="rounded-lg px-3 py-3 text-[15px] text-condensed text-foreground/90 hover:bg-surface/60 hover:text-primary transition-colors">' + l[1] + '</a>';
      });
      inner += '<a href="#contacto" class="mt-2 inline-flex items-center justify-center rounded-full gold-gradient px-5 py-3 text-[12px] text-condensed text-primary-foreground">Reservar sesión</a></nav>';
      panel.innerHTML = inner;
      header.appendChild(panel);
      var open = false;
      var setOpen = function (v) {
        open = v;
        panel.style.display = v ? "block" : "none";
        menuBtn.setAttribute("aria-expanded", v ? "true" : "false");
      };
      menuBtn.addEventListener("click", function () { setOpen(!open); });
      panel.addEventListener("click", function (e) {
        if (e.target.tagName === "A") setOpen(false);
      });
    }

    /* ---------- 4. Analítica con permiso ----------
       PostHog NO arranca hasta que el visitante pulsa "Aceptar" (guía de cookies
       de la AEPD y guía 2/2023 del CEPD: también hace falta permiso aunque no
       ponga cookies). La elección se guarda en localStorage "pds-consent"
       ("si" / "no"). El cargador está en el <head>: window.pdsAnalytics().
       "Configurar cookies" del pie vuelve a abrir el aviso. */
    try { localStorage.removeItem("pds-cookies"); } catch (e) {}
    (function () {
      var T = {
        es: { t: "Usamos una analítica anónima para saber cuánta gente visita la web. Solo se activa si la aceptas.", a: "Aceptar", r: "Rechazar", m: "Más información" },
        ca: { t: "Fem servir una analítica anònima per saber quanta gent visita la web. Només s'activa si l'acceptes.", a: "Acceptar", r: "Rebutjar", m: "Més informació" },
        en: { t: "We use anonymous analytics to count how many people visit the site. It only runs if you accept.", a: "Accept", r: "Reject", m: "More information" }
      };
      var st = document.createElement("style");
      st.textContent = ".pds-cc{position:fixed;left:16px;right:16px;bottom:16px;z-index:9999;max-width:560px;margin:0 auto;background:#141412;color:#F5F1E8;border:1px solid #2f2c26;border-radius:6px;padding:18px 18px 16px;font-size:14px;line-height:1.5;box-shadow:0 10px 40px rgba(0,0,0,.5)}"
        + ".pds-cc p{margin:0 0 14px}.pds-cc a{color:#C9A24D}"
        + ".pds-cc-b{display:flex;gap:10px}.pds-cc-b button{flex:1;padding:11px 14px;font:600 13px/1 'Barlow Condensed',system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;border-radius:4px;cursor:pointer;background:transparent;color:#F5F1E8;border:1px solid #C9A24D}"
        + ".pds-cc-b button:hover{background:#C9A24D;color:#0B0B0B}";
      document.head.appendChild(st);
      var box = null;
      function lang() { var l = "es"; try { l = localStorage.getItem("pds-lang") || "es"; } catch (e) {} return T[l] ? l : "es"; }
      function close() { if (box) { box.remove(); box = null; } }
      function choose(v) {
        try { localStorage.setItem("pds-consent", v); } catch (e) {}
        close();
        if (v === "si") { if (window.pdsAnalytics) window.pdsAnalytics(); }
        else if (window.__pdsPH) { location.reload(); }
      }
      function open() {
        close();
        var t = T[lang()];
        box = document.createElement("div");
        box.className = "pds-cc"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Cookies");
        box.innerHTML = "<p>" + t.t + " <a href=\"/cookies\">" + t.m + "</a></p><div class=\"pds-cc-b\"><button type=\"button\" data-v=\"no\">" + t.r + "</button><button type=\"button\" data-v=\"si\">" + t.a + "</button></div>";
        box.addEventListener("click", function (e) { var v = e.target.getAttribute && e.target.getAttribute("data-v"); if (v) choose(v); });
        document.body.appendChild(box);
      }
      document.addEventListener("click", function (e) {
        if (e.target.closest && e.target.closest("[data-pds-consent-open]")) { e.preventDefault(); open(); }
      });
      var saved = null; try { saved = localStorage.getItem("pds-consent"); } catch (e) {}
      if (saved !== "si" && saved !== "no") open();
    })();

    /* ---------- 5. Vídeos de la galería: carga diferida ----------
       Los vídeos viajan dentro de la cinta, así que hay más de uno.

       En escritorio el mp4 se carga cuando la galería se acerca a la pantalla y
       se reproduce mudo. En móvil NO se carga: son ~4,8 MB de datos que el
       visitante no ha pedido, y encima muchos móviles ni reproducen vídeo en
       segundo plano. Allí se queda el póster (14 KB) y el vídeo solo se
       descarga si el usuario lo abre en el visor. Lo mismo si el sistema pide
       ahorro de datos o detecta una conexión lenta. */
    var gallery = document.getElementById("gallery");
    if (gallery) {
      var con = navigator.connection || {};
      var ahorrar = window.matchMedia("(max-width: 900px)").matches
        || con.saveData === true
        || /2g/.test(con.effectiveType || "");

      var loadVideo = function (v) {
        if (!v || v.dataset.loaded === "1") return;
        var src = v.getAttribute("data-src");
        if (!src) return;
        v.dataset.loaded = "1";
        v.src = src;
        var p = v.play(); if (p && p.catch) p.catch(function () {});
      };
      window.pdsCargarVideo = loadVideo;

      var galVideos = function () { return gallery.querySelectorAll("video"); };
      if (!ahorrar && "IntersectionObserver" in window) {
        new IntersectionObserver(function (entries) {
          entries.forEach(function (e) {
            Array.prototype.forEach.call(galVideos(), function (v) {
              if (e.isIntersecting) loadVideo(v);
              else if (v.dataset.loaded === "1") v.pause();
            });
          });
        }, { rootMargin: "300px 0px" }).observe(gallery);
      }
    }

    /* ---------- 5 bis. Visor de la galería ----------
       Al hacer clic en cualquier pieza de la cinta se abre a pantalla completa
       y se pasa de una en una con las flechas, el teclado o deslizando. */
    (function () {
      var track = document.querySelector(".gallery-marquee-track");
      if (!track) return;

      // La cinta lleva las piezas duplicadas: nos quedamos con la primera copia.
      var items = [], vistos = {};
      Array.prototype.forEach.call(track.children, function (el) {
        var v = el.querySelector("video");
        var img = el.querySelector("img");
        var clave = v ? "video" : (img ? img.getAttribute("src") : null);
        if (!clave || vistos[clave]) return;
        vistos[clave] = true;
        items.push({
          tipo: v ? "video" : "img",
          src: v ? v.getAttribute("data-src") : img.getAttribute("src"),
          poster: v ? v.getAttribute("poster") : null,
          alt: (img ? img.getAttribute("alt") : "") || el.getAttribute("aria-label") || ""
        });
      });
      if (!items.length) return;

      /* El CSS del sitio viene compilado de Tailwind: solo trae las clases que
         ya usaba la página original. El visor es nuevo, así que lleva su propia
         hoja de estilos en lugar de clases que no existirían. */
      var css = document.createElement("style");
      css.textContent = [
        ".pds-visor{position:fixed;inset:0;z-index:200;display:none;align-items:center;justify-content:center;background:rgba(6,6,6,.96);backdrop-filter:blur(6px)}",
        ".pds-visor.abierto{display:flex}",
        ".pds-visor__medio{display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:4.5rem 4.5rem 4rem}",
        ".pds-visor__medio img,.pds-visor__medio video{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border-radius:14px;border:1px solid rgba(245,241,232,.14);box-shadow:0 30px 80px -30px rgba(0,0,0,.9)}",
        ".pds-visor__btn{position:absolute;display:inline-flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:999px;border:1px solid rgba(245,241,232,.25);background:rgba(0,0,0,.6);color:#F5F1E8;cursor:pointer;transition:border-color .2s,color .2s,background .2s}",
        ".pds-visor__btn:hover{border-color:#C9A24D;color:#C9A24D;background:rgba(0,0,0,.85)}",
        ".pds-visor__cerrar{top:14px;right:14px}",
        ".pds-visor__ant{left:14px;top:50%;margin-top:-23px}",
        ".pds-visor__sig{right:14px;top:50%;margin-top:-23px}",
        ".pds-visor__contador{position:absolute;bottom:18px;left:50%;transform:translateX(-50%);margin:0;padding:.35rem .9rem;border-radius:999px;background:rgba(0,0,0,.7);color:rgba(245,241,232,.85);font-size:12px;letter-spacing:.18em;pointer-events:none}",
        "@media (max-width:640px){.pds-visor__medio{padding:4rem .75rem 3.5rem}.pds-visor__ant{left:8px}.pds-visor__sig{right:8px}}"
      ].join("");
      document.head.appendChild(css);

      var flecha = function (d) {
        return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>';
      };
      var visor = document.createElement("div");
      visor.className = "pds-visor";
      visor.setAttribute("role", "dialog");
      visor.setAttribute("aria-modal", "true");
      visor.setAttribute("aria-label", "Galería");
      visor.innerHTML =
        '<button type="button" data-cerrar class="pds-visor__btn pds-visor__cerrar" aria-label="Cerrar galería">' +
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>' +
        '<button type="button" data-anterior class="pds-visor__btn pds-visor__ant" aria-label="Anterior">' + flecha("m15 18-6-6 6-6") + '</button>' +
        '<button type="button" data-siguiente class="pds-visor__btn pds-visor__sig" aria-label="Siguiente">' + flecha("m9 18 6-6-6-6") + '</button>' +
        '<div data-medio class="pds-visor__medio"></div>' +
        '<p data-contador class="pds-visor__contador text-condensed"></p>';
      document.body.appendChild(visor);

      var medio = visor.querySelector("[data-medio]");
      var contador = visor.querySelector("[data-contador]");
      var actual = 0, abierto = false, devolverFoco = null;

      var pintar = function (i) {
        actual = (i + items.length) % items.length;
        var it = items[actual];
        medio.innerHTML = it.tipo === "video"
          ? '<video src="' + it.src + '" poster="' + (it.poster || "") + '" controls autoplay loop playsinline></video>'
          : '<img src="' + it.src + '" alt="' + it.alt.replace(/"/g, "&quot;") + '">';
        contador.textContent = (actual + 1) + " / " + items.length;
      };

      var abrir = function (i, origen) {
        devolverFoco = origen || null;
        abierto = true;
        visor.classList.add("abierto");
        document.documentElement.style.overflow = "hidden";
        track.style.animationPlayState = "paused";
        pintar(i);
        visor.querySelector("[data-cerrar]").focus();
        phTrack("gallery_open", { index: i });
      };
      var cerrar = function () {
        abierto = false;
        visor.classList.remove("abierto");
        document.documentElement.style.overflow = "";
        track.style.animationPlayState = "";
        medio.innerHTML = "";
        if (devolverFoco) devolverFoco.focus();
      };

      visor.querySelector("[data-cerrar]").addEventListener("click", cerrar);
      visor.querySelector("[data-anterior]").addEventListener("click", function () { pintar(actual - 1); });
      visor.querySelector("[data-siguiente]").addEventListener("click", function () { pintar(actual + 1); });
      visor.addEventListener("click", function (e) { if (e.target === visor) cerrar(); });
      document.addEventListener("keydown", function (e) {
        if (!abierto) return;
        if (e.key === "Escape") cerrar();
        else if (e.key === "ArrowLeft") pintar(actual - 1);
        else if (e.key === "ArrowRight") pintar(actual + 1);
      });
      // deslizar en móvil
      var x0 = null;
      visor.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
      visor.addEventListener("touchend", function (e) {
        if (x0 === null) return;
        var d = e.changedTouches[0].clientX - x0;
        if (Math.abs(d) > 50) pintar(actual + (d < 0 ? 1 : -1));
        x0 = null;
      }, { passive: true });

      // cada pieza de la cinta abre el visor por su índice real
      Array.prototype.forEach.call(track.children, function (el) {
        var v = el.querySelector("video");
        var img = el.querySelector("img");
        var clave = v ? "video" : (img ? img.getAttribute("src") : null);
        var i = -1;
        for (var k = 0; k < items.length; k++) {
          if ((items[k].tipo === "video" && v) || (!v && img && items[k].src === clave)) { i = k; break; }
        }
        if (i === -1) return;
        /* En móvil la cinta se puede arrastrar con el dedo. Sin esto, al soltar
           después de deslizar se abría el visor sin querer: se ignora el clic
           cuando el dedo se ha movido más de 10 px. */
        var x0 = null, y0 = null, arrastro = false;
        el.addEventListener("pointerdown", function (e) { x0 = e.clientX; y0 = e.clientY; arrastro = false; });
        el.addEventListener("pointermove", function (e) {
          if (x0 === null) return;
          if (Math.abs(e.clientX - x0) > 10 || Math.abs(e.clientY - y0) > 10) arrastro = true;
        });
        el.addEventListener("click", function (e) {
          if (arrastro) { e.preventDefault(); arrastro = false; return; }
          abrir(i, el);
        });
      });
    })();

    /* ---------- 6. Road to Thailand carousel ---------- */
    var track = document.querySelector('#rtt .snap-mandatory');
    if (track) {
      var slides = track.children;
      var dotsWrap = track.parentElement.querySelector(".absolute.bottom-3");
      var dots = dotsWrap ? dotsWrap.querySelectorAll("button") : [];
      var prev = track.parentElement.querySelector('button[aria-label="Anterior"]');
      var next = track.parentElement.querySelector('button[aria-label="Siguiente"]');
      var current = 0;
      var go = function (i) {
        i = Math.max(0, Math.min(slides.length - 1, i));
        current = i;
        track.scrollTo({ left: slides[i].offsetLeft - track.offsetLeft, behavior: "smooth" });
      };
      if (prev) prev.addEventListener("click", function () { go(current - 1); });
      if (next) next.addEventListener("click", function () { go(current + 1); });
      dots.forEach(function (d, i) { d.addEventListener("click", function () { go(i); }); });
      var syncDots = function () {
        var idx = Math.round(track.scrollLeft / track.clientWidth);
        current = idx;
        dots.forEach(function (d, i) {
          if (i === idx) { d.classList.add("w-6", "bg-primary"); d.classList.remove("w-2", "bg-foreground/40", "hover:bg-foreground/60"); }
          else { d.classList.remove("w-6", "bg-primary"); d.classList.add("w-2", "bg-foreground/40", "hover:bg-foreground/60"); }
        });
      };
      track.addEventListener("scroll", function () { window.requestAnimationFrame(syncDots); }, { passive: true });
    }

    /* ---------- 7. Contacto ----------
       Ya no hay formulario: el botón "Contactar con Pol" es un enlace directo a
       WhatsApp con el mensaje puesto. La web no recoge ni un dato, así que aquí
       no hay nada que manejar. El clic lo registra el bloque de abajo. */

    /* ---------- 9. CTA click tracking ----------
       Fires cta_click for the primary conversion buttons (gold CTAs, the
       floating button, and the direct WhatsApp/Instagram/TikTok/email links). */
    document.addEventListener("click", function (e) {
      var el = e.target.closest("a, button");
      if (!el) return;
      var label = (el.textContent || "").trim().slice(0, 60);
      var href = el.getAttribute("href") || "";
      if (/wa\.me|whatsapp/i.test(href)) {
        phTrack("cta_click", { type: "whatsapp", label: label });
        // el botón grande de la sección de contacto cuenta como lead
        if (el.closest("#contacto")) phTrack("lead_received", { channel: "whatsapp", label: label });
        return;
      }
      if (/instagram\.com/i.test(href)) { phTrack("cta_click", { type: "instagram", label: label }); return; }
      if (/tiktok\.com/i.test(href)) { phTrack("cta_click", { type: "tiktok", label: label }); return; }
      if (/^mailto:/i.test(href)) { phTrack("cta_click", { type: "email", label: label }); return; }
      if (el.classList.contains("gold-gradient") || href === "#contacto" || /reservar|solicitar|asesor|contactar|patrocinio/i.test(label)) {
        phTrack("cta_click", { type: "reserva", label: label, target: href });
      }
    }, true);

    /* ---------- 8. Language switcher ES / CA / EN ----------
       Translations were extracted from the original app into i18n.json.
       Every text node's original Spanish is snapshotted once; switching maps
       it to the target language and switching back to ES restores it. */
    (function () {
      var langBtns = Array.prototype.slice.call(
        document.querySelectorAll('header button')
      ).filter(function (b) { return /^(ES|CA|EN)$/.test(b.textContent.trim()); });
      if (!langBtns.length) return;

      var heroH1 = document.querySelector('#inicio h1');

      // Wrap the last two words of a title in the gold-gradient span, like the app.
      var buildHero = function (title) {
        var words = title.split(" ");
        if (words.length < 2) return title;
        var head = words.slice(0, words.length - 2).join(" ");
        var tail = words.slice(words.length - 2).join(" ");
        return (head ? head + " " : "") + '<span class="text-gold-gradient">' + tail + "</span>";
      };

      // "no-cache" revalida con el servidor: si se tocan las traducciones, el
      // visitante que vuelve las ve al momento en vez de arrastrar la copia vieja.
      fetch("/assets/i18n.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (data) {
        var map = data.map || {};
        var hero = data.hero || {};

        // Snapshot translatable text nodes (skip scripts/styles and the hero H1,
        // which is rebuilt separately because its markup is split by a <span>).
        var textNodes = [];
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
          acceptNode: function (n) {
            if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
            var p = n.parentNode;
            while (p && p !== document.body) {
              var tag = p.nodeName;
              if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return NodeFilter.FILTER_REJECT;
              if (heroH1 && p === heroH1) return NodeFilter.FILTER_REJECT;
              p = p.parentNode;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
        });
        while (walker.nextNode()) {
          var n = walker.currentNode;
          n.__es = n.nodeValue;
          textNodes.push(n);
        }

        // Snapshot translatable attributes.
        var attrNames = ["placeholder", "aria-label", "title", "alt"];
        var attrEls = [];
        Array.prototype.forEach.call(document.querySelectorAll("[placeholder],[aria-label],[title],[alt]"), function (el) {
          var store = {};
          attrNames.forEach(function (a) { if (el.hasAttribute(a)) store[a] = el.getAttribute(a); });
          attrEls.push({ el: el, orig: store });
        });

        var apply = function (lang) {
          // text nodes
          for (var i = 0; i < textNodes.length; i++) {
            var node = textNodes[i], orig = node.__es, key = orig.trim();
            if (lang === "es") { node.nodeValue = orig; continue; }
            var t = map[key];
            node.nodeValue = (t && t[lang]) ? orig.replace(key, t[lang]) : orig;
          }
          // attributes
          for (var j = 0; j < attrEls.length; j++) {
            var rec = attrEls[j];
            for (var a in rec.orig) {
              if (!Object.prototype.hasOwnProperty.call(rec.orig, a)) continue;
              var ov = rec.orig[a], k = ov.trim();
              if (lang === "es") { rec.el.setAttribute(a, ov); continue; }
              var tt = map[k];
              rec.el.setAttribute(a, (tt && tt[lang]) ? ov.replace(k, tt[lang]) : ov);
            }
          }
          // hero headline (split markup)
          if (heroH1 && hero[lang] && hero[lang].title) heroH1.innerHTML = buildHero(hero[lang].title);
          // active button styling + document language
          langBtns.forEach(function (b) {
            var on = b.textContent.trim().toLowerCase() === lang;
            if (on) {
              b.classList.add("bg-primary", "text-primary-foreground");
              b.classList.remove("text-muted-foreground", "hover:text-foreground");
            } else {
              b.classList.remove("bg-primary", "text-primary-foreground");
              b.classList.add("text-muted-foreground", "hover:text-foreground");
            }
          });
          document.documentElement.lang = lang;
          try { localStorage.setItem("pds-lang", lang); } catch (e) {}
        };

        langBtns.forEach(function (b) {
          b.addEventListener("click", function () { apply(b.textContent.trim().toLowerCase()); });
        });

        var saved = null;
        try { saved = localStorage.getItem("pds-lang"); } catch (e) {}
        if (saved && saved !== "es") apply(saved);
      }).catch(function () { /* i18n unavailable — stays in Spanish */ });
    })();
  });
})();
