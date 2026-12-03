# Software Architecture & Security Specification
**Madrasa Taleem Portal (جامعہ السلفیہ دعوۃ الحق کوئٹہ / Institute of Islamic Education)**

---

![Madrasa Taleem Portal Architecture & Security Flow](C:/Users/yaseen/.gemini/antigravity/brain/2cb3b4f9-e16b-465d-89d3-e86c52a55f1d/madrasa_architecture_1788875371476.jpg)

---

## 🏗️ 1. Complete Architecture & Data Flow Diagram

The diagram below outlines the end-to-end lifecycle: from Development Environment to Hosting & Desktop packaging, Runtime Client execution, and the Backend Cloud Database with its Security Enforcements.

```mermaid
flowchart TB
    subgraph DEV ["1. DEVELOPMENT & BUILD LAYER"]
        direction TB
        VSC["VS Code / Antigravity IDE"]
        SRC["Source Code (React 19 + TypeScript + Tailwind v4)"]
        BUILD["Vite Bundler & Optimizer"]
        VSC --> SRC --> BUILD
    end

    subgraph DEPLOY ["2. DEPLOYMENT & ARTIFACTS"]
        direction TB
        WEB_DIST["Web Build Artifacts (dist/)\n• index.html\n• React Bundle JS\n• Stylesheet CSS\n• Assets (logo, icons)"]
        DESK_DIST["Desktop Portable Package\n• Electron Wrapper\n• Madrasa Taleem Portal.exe\n• Local Assets"]
        BUILD --> WEB_DIST
        BUILD --> DESK_DIST
    end

    subgraph HOSTING ["3. HOSTING & INFRASTRUCTURE"]
        direction TB
        CLOUD_HOST["Cloud Web Hosting\n(Netlify CDN / cPanel / Apache)\n• Global Edge Delivery\n• HTTPS / SSL Enforced\n• .htaccess SPA Routing"]
        STANDALONE["Windows Offline Run\n(Direct .exe on Windows 10/11)\n• 100% Offline Mode\n• Local USB / File System"]
        WEB_DIST --> CLOUD_HOST
        DESK_DIST --> STANDALONE
    end

    subgraph CLIENT ["4. END-USER RUNTIME ENVIRONMENT"]
        direction TB
        BROWSER["Web Browser\n(Mobile / PC Chrome, Safari)"]
        DESK_APP["Native Desktop Window\n(Electron Desktop Shell)"]
        CLOUD_HOST -->|HTTPS Requests| BROWSER
        STANDALONE -->|Local File Loading| DESK_APP
        
        CSR["Client-Side Application Core (React 19)\n• Multi-Language Engine (Pashto, Urdu, Arabic, English)\n• Role-Based Views (Admin / Teacher)\n• Print Engine (A5 Vouchers, Cards, Slips, PDFs)"]
        BROWSER --> CSR
        DESK_APP --> CSR
    end

    subgraph BACKEND ["5. DATA LAYER & EXTERNAL SERVICES"]
        direction TB
        SUPABASE["Cloud Database (Supabase / PostgreSQL)\n• Live Cloud Sync across cities\n• Automated Daily Backups\n• Encrypted at Rest & Transit"]
        LOCAL_CACHE["Local Storage Cache (Offline Redundancy)\n• Instant Fallback if Internet drops\n• Local Device Snapshots"]
        WHATSAPP["WhatsApp Notification Gateway\n• Instant Fee & Attendance Alerts"]
        FONTS["Asset Delivery\n• Amiri & Noto Nastaliq Urdu Fonts"]
        
        CSR <-->|SSL / WSS Secure Realtime| SUPABASE
        CSR <-->|Instant Sync| LOCAL_CACHE
        CSR -->|Direct Link| WHATSAPP
        CSR -->|Cached Styles| FONTS
    end

    subgraph SEC ["🛡️ SECURITY & PROTECTION SHIELD"]
        direction TB
        SEC_FRONT["FRONTEND SECURITY\n• RBAC: Admin vs Teacher Separation\n• Zero-Credential Exposure in Production\n• XSS Protection via React DOM Escaping\n• Input Validation & Sanitization"]
        SEC_TRANS["TRANSPORT SECURITY\n• HTTPS / TLS 1.3 Encryption\n• Secure WebSocket (WSS)\n• Content Security Policy (CSP)\n• Electron Context Isolation"]
        SEC_DATA["BACKEND & DATA SECURITY\n• Row Level Security (RLS) on PostgreSQL\n• Anon Key Isolation (No Service Secrets Exposed)\n• Double Layer: Cloud Backup + Local USB Backup\n• Tamper-Proof Audit Logging"]
    end

    CSR -.-> SEC_FRONT
    CLOUD_HOST -.-> SEC_TRANS
    SUPABASE -.-> SEC_DATA
```

---

## ⚙️ 2. How the Software Works (Data Flow Step-by-Step)

### Step 1: Client Request & Initialization
1. When a user opens the software on **Mobile, Web Browser**, or **Desktop App (`.exe`)**:
   - The application shell (`index.html`) loads with ultra-fast optimized CSS and JavaScript bundles.
   - The **Multi-Language Engine (`useLanguage`)** checks the saved language preference (Pashto, Urdu, English, or Arabic) and dynamically sets text direction (`dir="rtl"` or `dir="ltr"`) and appropriate typography (`Amiri` / `Noto Nastaliq` / `Sans`).

### Step 2: Authentication & Role-Based Access Control (RBAC)
2. **Login Process**:
   - The user enters their credentials.
   - The system validates identity and assigns an active Role:
     - **👑 منتظمِ اعلیٰ (Admin)**: Full access to all finances, student records, fee collection, teacher payroll, examinations, and settings.
     - **📖 استاد / معلمہ (Teacher)**: Restricted view. Can only view their assigned classes, mark attendance for their students, and record Hifz / examination marks. Financial accounts and administrative settings are completely hidden and locked.

### Step 3: Dual-Mode Operation (Cloud Live Sync + 100% Offline Local Mode)
3. **Real-time Synchronization**:
   - **Online Mode**: When internet is available, every attendance record, fee payment, student admission, or exam score is instantly synced to the **Supabase PostgreSQL Cloud Database**. Different computers in different cities view the exact same live data in real-time.
   - **Offline Mode**: If the internet disconnects or is unavailable, the software automatically saves and reads from the local device storage (`localStorage` / local JSON snapshots). Nothing stops functioning—you can still mark attendance, collect fees, and print vouchers offline. When internet is restored, changes can synchronize to the cloud.

### Step 4: Computerized Documents & Instant Printing
4. Whenever an action is triggered (Collect Fee, New Admission, Pay Salary, Exam Result):
   - The system generates an official A5 computerized document in [`PrintModal.tsx`](file:///C:/Users/yaseen/.gemini/antigravity/scratch/madrasa_cloud_web/src/components/print/PrintModal.tsx).
   - The document is 100% localized in the chosen language (headers, field labels, amounts in PKR, cashier & principal signature lines, and official disclaimer).
   - With 1 tap, you can **Print via thermal/laser printer** or generate a WhatsApp notification to send directly to the parent's phone.

---

## 🔒 3. Complete Security Breakdown (Frontend, Backend & Network)

| Security Domain | Implemented Protections | Technical Details |
| :--- | :--- | :--- |
| **Frontend Security** | • **Zero Credential Exposure**<br>• **Role Separation (RBAC)**<br>• **XSS Prevention**<br>• **Form Validation** | • All default passwords, test 2FA secret keys, and backup bypass codes are completely eliminated from client bundles.<br>• Teachers cannot access financial routes or modify tuition fee parameters.<br>• React 19 automatically escapes all user inputs to prevent Cross-Site Scripting (XSS). |
| **Backend & Cloud Security** | • **Row-Level Security (RLS)**<br>• **Encrypted PostgreSQL**<br>• **Public/Private Key Separation** | • Supabase database policies restrict read/write permissions based on authenticated sessions.<br>• Master service-role secrets are never packaged inside the client or mobile builds; only strictly limited client keys with RLS are utilized.<br>• Cloud data is encrypted at rest (AES-256) and backed up daily. |
| **Network & Transport** | • **HTTPS / TLS 1.3**<br>• **CORS Policy**<br>• **WSS (Secure WebSockets)** | • All communication over the internet is encrypted via TLS 1.3.<br>• Unauthorized domains cannot execute unauthorized API calls against the backend.<br>• SPA routing is strictly regulated via `.htaccess` with HTTPS auto-redirection. |
| **Desktop App Security** | • **Electron Sandbox**<br>• **Context Isolation**<br>• **Local Air-Gapped Operation** | • Electron runs with `contextIsolation: true` and `nodeIntegration: false`, preventing arbitrary script execution.<br>• The portable `.exe` can run in completely air-gapped systems without internet access, ensuring zero data leakage. |
| **Disaster Recovery & Backup** | • **Double Redundancy**<br>• **Portable USB Mirror**<br>• **Hardcopy Vouchers** | • If the cloud database is ever unavailable, the system continues running from local storage.<br>• Full system portable mirrors (`Madrasa_Taleem_Portal_v2.0_Portable.zip`) can be kept on USB drives as physical cold backups. |

---

## 📱 4. Deployment Channels Supported

1. **Windows Desktop App (`.exe`)**:
   - Standalone portable executable. Runs on Windows 10/11 without installation or administrative privileges.
2. **Local Area Network (LAN / Wi-Fi)**:
   - Run server locally via `MOBILE_AUR_PC_CONNECT.bat` and access directly on mobile phones or other PCs on the same Wi-Fi via `http://192.168.100.13:5173`.
3. **Cloud Web Deployment**:
   - Deploy `Madrasa_Web_Hosting_Upload.zip` to any hosting provider (cPanel, Hostinger, Netlify) for 24/7 global accessibility from any mobile, tablet, or PC worldwide.
