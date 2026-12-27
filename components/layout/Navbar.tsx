"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/context/i18n-context";
import { LanguageToggle } from "@/components/ui/LanguageToggle";
import { Button } from "@/components/ui/Button";
import { getSiteIdentity } from "@/lib/data/site";
import { companyData, pick } from "@/lib/data/company";
import { IS_COMPANY_MODE, AI_CHAT_MODE, AI_CHAT_URL } from "@/lib/site-mode";
import { FiMenu, FiX, FiDownload, FiTerminal, FiArrowRight, FiCpu } from "react-icons/fi";

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const { t, locale } = useI18n();
  const identity = getSiteIdentity(locale);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [ollamaAvailable, setOllamaAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMobileMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (AI_CHAT_MODE === "enabled") {
      fetch("/api/chat-ai/status")
        .then((res) => res.json())
        .then((data) => setOllamaAvailable(Boolean(data.available)))
        .catch(() => setOllamaAvailable(false));
    }
  }, []);

  if (
    pathname.startsWith("/utbk-ukppu") ||
    pathname.startsWith("/app/utbk-ukppu") ||
    pathname.startsWith("/app/floor-plan")
  ) {
    return null;
  }

  const navLinks = [
    { href: "/", label: t.nav.home },
    { href: "/about", label: t.nav.about },
    { href: "/products", label: t.nav.products },
    { href: "/apps", label: t.nav.apps },
    ...(IS_COMPANY_MODE ? [{ href: "/ai", label: t.nav.ai }] : []),
    { href: "/experience", label: t.nav.experience },
    { href: "/skills", label: t.nav.skills },
    { href: "/projects", label: t.nav.projects },
    { href: "/contact", label: t.nav.contact },
  ];

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  const chatAiHref = AI_CHAT_MODE === "redirect" ? AI_CHAT_URL : "/app/chat-ai";
  const isChatAiExternal = AI_CHAT_MODE === "redirect";

  return (
    <header
      style={{ viewTransitionName: "site-header" }}
      className={`sticky top-0 z-50 w-full bg-[var(--surface)] border-b-2 border-[var(--navy)] transition-shadow duration-300 ${
        scrolled ? "shadow-lg" : ""
      }`}
    >
      {/* Top Microbar (Desktop Fixed Height: 28px) */}
      <div className="hidden md:flex items-center justify-between px-4 lg:px-8 h-[28px] bg-[var(--navy)] text-[var(--surface)] text-[11px] font-mono border-b border-[var(--surface)]/20">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="text-[var(--gold)] font-bold tracking-wider">PATRIAWORKS</span>
          </span>
          <span className="text-white/30">|</span>
          <span className="text-white/90">{t.nav.availableForWork}</span>
        </div>
        <div className="flex items-center gap-2 text-white/70">
          <span>{IS_COMPANY_MODE ? pick(companyData.location, locale) : "Wahyu Patriaji"}</span>
        </div>
      </div>

      {/* Main Navbar Row (Fixed Height: 60px) */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-[60px] flex items-center justify-between gap-2">
        {/* Brand Logo */}
        <Link
          href="/"
          className="flex items-center gap-2 group focus:outline-none shrink-0"
          aria-label={
            IS_COMPANY_MODE
              ? `${identity.name}, Homepage`
              : "Wahyu Patriaji, PatriaWorks Homepage"
          }
        >
          <div className="w-8 h-8 bg-[var(--navy)] text-[var(--gold)] border-2 border-[var(--navy)] flex items-center justify-center font-mono font-black text-sm retro-shadow-sm group-hover:bg-[var(--navy-light)] transition-all">
            <FiTerminal className="w-4 h-4 group-hover:scale-110 transition-transform" />
          </div>
          <div className="flex flex-col">
            <span className="font-display font-black text-base sm:text-lg text-[var(--navy)] tracking-tight leading-none group-hover:text-[var(--green)] transition-colors">
              {IS_COMPANY_MODE ? "PATRIAWORKS" : "WAHYU"}
            </span>
            <span className="font-mono text-[9px] font-bold text-[var(--green)] tracking-wider uppercase mt-0.5">
              {IS_COMPANY_MODE ? identity.role : "Engineer"}
            </span>
          </div>
        </Link>

        {/* Desktop Navigation Links */}
        <nav
          className="relative hidden xl:flex items-center gap-1"
          aria-label="Main Navigation"
        >
          <span className="nav-highlight hidden retro-shadow-sm" aria-hidden="true" />
          {navLinks.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`nav-link relative px-2.5 py-1 text-xs font-bold font-mono transition-colors whitespace-nowrap ${
                  active
                    ? "bg-[var(--navy)] text-[var(--surface)] border border-[var(--navy)] retro-shadow-sm"
                    : "text-[var(--navy)] hover:bg-[var(--surface-dark)] hover:text-[var(--navy)] border border-transparent"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Actions (Language Toggle, Chat AI & CV Download) */}
        <div className="hidden xl:flex items-center gap-2 shrink-0">
          <LanguageToggle />
          {AI_CHAT_MODE !== "disabled" && (
            <Button
              href={chatAiHref}
              external={isChatAiExternal}
              variant={ollamaAvailable === false && AI_CHAT_MODE === "enabled" ? "outline" : "secondary"}
              size="sm"
              className="text-xs px-2.5 py-1.5 h-8"
              title={ollamaAvailable === false && AI_CHAT_MODE === "enabled" ? t.chatAi.unavailableTitle : undefined}
              leftIcon={<FiCpu className={`w-3.5 h-3.5 ${ollamaAvailable === false && AI_CHAT_MODE === "enabled" ? "text-amber-600" : ""}`} />}
            >
              {t.chatAi.nav} {ollamaAvailable === false && AI_CHAT_MODE === "enabled" && "(Off)"}
            </Button>
          )}
          <Button
            href={IS_COMPANY_MODE ? "/contact" : "/cv/cv-wahyu-patriaji.pdf"}
            external={!IS_COMPANY_MODE}
            variant="gold"
            size="sm"
            className="text-xs px-3 py-1.5 h-8"
            leftIcon={
              IS_COMPANY_MODE ? (
                <FiArrowRight className="w-3.5 h-3.5" />
              ) : (
                <FiDownload className="w-3.5 h-3.5" />
              )
            }
          >
            {t.nav.downloadCV}
          </Button>
        </div>

        {/* Mobile Menu Toggle & Language */}
        <div className="flex items-center gap-2 xl:hidden">
          <LanguageToggle />
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-controls="mobile-menu"
            className="p-2 border-2 border-[var(--navy)] bg-[var(--surface-light)] text-[var(--navy)] retro-shadow-sm focus:outline-none"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <FiX className="w-6 h-6" />
            ) : (
              <FiMenu className="w-6 h-6" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div
          id="mobile-menu"
          className="xl:hidden max-h-[calc(100dvh-60px)] overflow-y-auto overscroll-contain border-t-2 border-[var(--navy)] bg-[var(--surface)] px-4 pt-3 pb-6 space-y-3 animate-drop shadow-xl"
        >
          <nav className="flex flex-col space-y-1.5" aria-label="Mobile Navigation">
            {navLinks.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`px-4 py-2.5 text-sm font-bold font-mono border-2 border-[var(--navy)] ${
                    active
                      ? "bg-[var(--navy)] text-[var(--surface)] retro-shadow-sm"
                      : "bg-[var(--surface-light)] text-[var(--navy)]"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="pt-2 space-y-2" onClick={() => setMobileMenuOpen(false)}>
            {AI_CHAT_MODE !== "disabled" && (
              <Button
                href={chatAiHref}
                external={isChatAiExternal}
                variant={ollamaAvailable === false && AI_CHAT_MODE === "enabled" ? "outline" : "secondary"}
                size="md"
                fullWidth
                leftIcon={<FiCpu className={`w-4 h-4 ${ollamaAvailable === false && AI_CHAT_MODE === "enabled" ? "text-amber-600" : ""}`} />}
              >
                {t.chatAi.nav} {ollamaAvailable === false && AI_CHAT_MODE === "enabled" && "(Offline)"}
              </Button>
            )}
            <Button
              href={IS_COMPANY_MODE ? "/contact" : "/cv/cv-wahyu-patriaji.pdf"}
              external={!IS_COMPANY_MODE}
              variant="gold"
              size="md"
              fullWidth
              leftIcon={
                IS_COMPANY_MODE ? (
                  <FiArrowRight className="w-4 h-4" />
                ) : (
                  <FiDownload className="w-4 h-4" />
                )
              }
            >
              {t.nav.downloadCV}
            </Button>
          </div>
        </div>
      )}
    </header>
  );
};
