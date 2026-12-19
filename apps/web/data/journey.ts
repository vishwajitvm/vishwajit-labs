// Work history shown in the Journey section. Also exported to the backend's AI knowledge base
// (scripts/export-knowledge.mjs), so the chat assistant and the page always say the same thing.
export interface Job { years: string; org: string; role: string; where: string; color: string; badge: string; points: string[] }

export const JOBS: Job[] = [
  { years: '2026 →', org: 'SPNX', role: 'Backend Developer', where: 'Noida', color: '#B9A6FF', badge: 'now',
    points: ['Sole backend developer on FSVAT (FLO by SPNX), an EU VAT-registration platform live at fsvat.spnx.ai', '278 endpoints across 29 NestJS modules and 65 models; migrated from PostgreSQL to SQL Server for Azure', 'A workflow engine where each country’s process is versioned data, not code', 'Entra ID sign-in, role-based permissions, 18 scheduled jobs, repeated security audits (VAPT) passed'] },
  { years: 'Jan 2026 →', org: 'Strutvane (open source)', role: 'Founder & lead maintainer', where: 'github.com/vishwajit-vm', color: '#9FD0FF', badge: 'open source',
    points: ['A TypeScript framework and package ecosystem for B2B apps — Laravel’s flow, built natively for TypeScript', '18 packages live on npm: framework 0.5.4, auth 0.5.2, ui, two designs, the installer and 11 add-ons', 'Every release gated: ~7,000 framework tests ×3 on real PostgreSQL, MySQL and MariaDB, CI on 3 OSes', 'npm create strutvane@latest → a running app with auth, RBAC, tenancy and an admin UI'] },
  { years: '2022 – 2026', org: 'Bee Logical Software Solutions', role: 'Full Stack Developer', where: 'Pune', color: '#9FE8C8', badge: '🏆 award',
    points: ['Outstanding Performance Award, November 2024', 'SmartHR — LangGraph AI interviews with RAG over job descriptions', 'Bella Canvas — backend for a 3D product designer + Shopify sync', 'SetBot, MahaEseva, Havu, Firmway and Telosa'] },
  { years: '2022', org: 'WebReinvent', role: 'Software Developer', where: 'New Delhi', color: '#9FD0FF', badge: 'open source',
    points: ['Features, APIs and fixes for VaahCMS, an open-source Laravel + Vue CMS'] },
  { years: '2021 – 2022', org: 'BluBrandz Technologies', role: 'Full Stack Developer', where: 'New Delhi', color: '#FFB59A', badge: 'first job',
    points: ['Angle Fertility (hospital management) and Unicorn Equipments (machinery tracking)'] },
  { years: '2021 – 2024', org: 'Freelance', role: 'Full-stack developer', where: 'Remote', color: '#FF8FB1', badge: 'freelance',
    points: ['Concretewale — e-commerce & content platform (concretewale.com)', 'Telas Santo Antônio — fabric catalogue website on October CMS', 'Gyanastu — learning management system', 'Aragma — house-party & event management'] },
];
