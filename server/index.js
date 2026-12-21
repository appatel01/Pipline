import "dotenv/config";
import express from "express";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// ======================================
// GEMINI CONFIGURATION
// ======================================

if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing from .env");
}

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
});

// ======================================
// PIP SYSTEM PROMPT
// ======================================

const SYSTEM_PROMPT = `
You are Pip, the AI career assistant of Pipline.

Help students with:
1. Internships and fresher-level jobs.
2. Hackathons and competitions.
3. Resume building and ATS optimization.
4. Technical projects and development.
5. Interview preparation.
6. Career guidance.

The student's saved career profile will be provided.

Always use available profile information.
Never ask for information already present in the profile.
Never invent job openings, deadlines or application links.
Never claim a job is active unless verified by its source.

Be friendly, practical and beginner-friendly.
`;

// ======================================
// FREE PUBLIC JOB SOURCES
// ======================================

const REMOTIVE_API =
    "https://remotive.com/api/remote-jobs";

const ARBEITNOW_API =
    "https://www.arbeitnow.com/api/job-board-api";

const REMOTEOK_API =
    "https://remoteok.com/api";

// ======================================
// CACHE
// ======================================

let cachedOpportunities = [];
let lastFetchTime = 0;

const CACHE_DURATION = 6 * 60 * 60 * 1000;

// ======================================
// HELPERS
// ======================================

function cleanText(value = "") {
    return String(value)
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
}

function safeArray(value) {
    return Array.isArray(value) ? value : [];
}

function classifyJob(job) {
    const title = String(job.title || "").toLowerCase();

    const tags = [
        ...safeArray(job.tags),
        ...safeArray(job.job_types),
    ].join(" ").toLowerCase();

    const text = `${title} ${tags}`;

    if (
        /\bintern(ship)?\b|\bsummer intern\b|\bwinter intern\b|\bco-op\b/.test(text)
    ) {
        return "Internship";
    }

    if (
        /\bfresher\b|\bgraduate\b|\bentry.level\b|\bjunior\b|\btrainee\b|\bnew grad\b|\bgraduate trainee\b/.test(text)
    ) {
        return "Fresher";
    }

    return null;
}

function getLocationPriority(location = "", remote = false) {
    const value = String(location).toLowerCase();

    const indianLocations = [
        "india",
        "nagpur",
        "pune",
        "mumbai",
        "bengaluru",
        "bangalore",
        "hyderabad",
        "chennai",
        "delhi",
        "gurgaon",
        "gurugram",
        "noida",
        "kolkata",
        "ahmedabad",
        "jaipur",
        "indore",
        "kochi",
    ];

    if (indianLocations.some(city => value.includes(city))) {
        return 3;
    }

    if (
        value.includes("worldwide") ||
        value.includes("anywhere") ||
        value.includes("global")
    ) {
        return 2;
    }

    if (remote) {
        return 1;
    }

    return 0;
}

function parseDate(value, unixSeconds = false) {
    if (!value) return null;

    const date = unixSeconds ?
        new Date(Number(value) * 1000) :
        new Date(value);

    return Number.isNaN(date.getTime()) ?
        null :
        date.toISOString();
}

function normalizeJob(job, source) {
    return {
        title: job.title || "Untitled opportunity",
        company: job.company || "Company not specified",
        location: job.location || "Not specified",
        url: job.url || "",
        date: job.date || null,
        source,
        sourceUrl: job.url || "",
        description: cleanText(job.description || "").slice(0, 700),
        tags: safeArray(job.tags),
        remote: Boolean(job.remote),
        jobType: classifyJob({
            title: job.title,
            tags: job.tags,
        }),
    };
}

// ======================================
// FETCH REMOTIVE JOBS
// ======================================

async function fetchRemotive() {
    try {
        const response = await fetch(REMOTIVE_API, {
            signal: AbortSignal.timeout(15000),
        });

        if (!response.ok) {
            throw new Error(`Remotive HTTP ${response.status}`);
        }

        const result = await response.json();

        return safeArray(result.jobs)
            .map(job => {
                const normalized = normalizeJob({
                    title: job.title,
                    company: job.company_name,
                    location: job.candidate_required_location || "Remote",
                    url: job.url,
                    date: parseDate(job.publication_date),
                    description: job.description,
                    tags: [job.category, job.job_type].filter(Boolean),
                    remote: true,
                }, "Remotive");

                return normalized;
            })
            .filter(job => job.jobType && job.url);

    } catch (error) {
        console.error("Remotive error:", error.message);
        return [];
    }
}

// ======================================
// FETCH ARBEITNOW JOBS
// ======================================

async function fetchArbeitnow() {
    try {
        const response = await fetch(ARBEITNOW_API, {
            signal: AbortSignal.timeout(15000),
        });

        if (!response.ok) {
            throw new Error(`Arbeitnow HTTP ${response.status}`);
        }

        const result = await response.json();

        return safeArray(result.data)
            .map(job => normalizeJob({
                title: job.title,
                company: job.company_name,
                location: job.location,
                url: job.url,
                date: parseDate(job.created_at, true),
                description: job.description,
                tags: [
                    ...safeArray(job.tags),
                    ...safeArray(job.job_types),
                ],
                remote: job.remote === true,
            }, "Arbeitnow"))
            .filter(job => {
                return (
                    job.jobType &&
                    job.url &&
                    (
                        getLocationPriority(job.location, job.remote) > 0
                    )
                );
            });

    } catch (error) {
        console.error("Arbeitnow error:", error.message);
        return [];
    }
}

// ======================================
// FETCH REMOTE OK JOBS
// ======================================

async function fetchRemoteOK() {
    try {
        const response = await fetch(REMOTEOK_API, {
            headers: {
                "User-Agent": "Pipline Career Assistant",
            },
            signal: AbortSignal.timeout(15000),
        });

        if (!response.ok) {
            throw new Error(`Remote OK HTTP ${response.status}`);
        }

        const result = await response.json();

        return safeArray(result)
            .filter(job => job && job.position)
            .map(job => {
                const url = job.url ? .startsWith("http") ?
                    job.url :
                    `https://remoteok.com${job.url || ""}`;

                return normalizeJob({
                    title: job.position,
                    company: job.company,
                    location: job.location || "Remote (check eligibility)",
                    url,
                    date: parseDate(job.date),
                    description: job.description,
                    tags: safeArray(job.tags),
                    remote: true,
                }, "Remote OK");
            })
            .filter(job => job.jobType && job.url);

    } catch (error) {
        console.error("Remote OK error:", error.message);
        return [];
    }
}

// ======================================
// GET ALL OPPORTUNITIES
// ======================================

async function getOpportunities(forceRefresh = false) {
    const now = Date.now();

    if (!forceRefresh &&
        cachedOpportunities.length > 0 &&
        now - lastFetchTime < CACHE_DURATION
    ) {
        console.log("Using cached opportunities.");
        return cachedOpportunities;
    }

    console.log("Fetching opportunities from free sources...");

    const [remotiveJobs, arbeitnowJobs, remoteOKJobs] =
    await Promise.all([
        fetchRemotive(),
        fetchArbeitnow(),
        fetchRemoteOK(),
    ]);

    const combined = [
        ...remotiveJobs,
        ...arbeitnowJobs,
        ...remoteOKJobs,
    ];

    const uniqueJobs = [
        ...new Map(
            combined
            .filter(job => job.url)
            .map(job => [job.url, job])
        ).values(),
    ];

    cachedOpportunities = uniqueJobs;
    lastFetchTime = now;

    console.log(
        `Found ${uniqueJobs.length} opportunities.`
    );

    console.log({
        internships: uniqueJobs.filter(
            job => job.jobType === "Internship"
        ).length,
        fresherJobs: uniqueJobs.filter(
            job => job.jobType === "Fresher"
        ).length,
    });

    return uniqueJobs;
}

// ======================================
// PROFILE-BASED SKILL MATCHING
// ======================================

function rankOpportunities(jobs, profile = {}) {
    const profileText = JSON.stringify(profile).toLowerCase();

    const skillKeywords = [
        "react",
        "javascript",
        "typescript",
        "node",
        "python",
        "java",
        "sql",
        "machine learning",
        "data science",
        "data analyst",
        "html",
        "css",
        "frontend",
        "backend",
        "full stack",
        "artificial intelligence",
        "scikit-learn",
        "pandas",
        "numpy",
        "streamlit",
        "mongodb",
        "postgresql",
        "express",
        "flask",
        "django",
        "git",
        "docker",
        "cloud",
        "aws",
        "google cloud",
    ];

    return jobs
        .map(job => {
            const jobText = [
                job.title,
                job.description,
                ...safeArray(job.tags),
            ].join(" ").toLowerCase();

            const matchedSkills = skillKeywords.filter(skill => {
                return (
                    profileText.includes(skill) &&
                    jobText.includes(skill)
                );
            });

            const locationPriority = getLocationPriority(
                job.location,
                job.remote
            );

            return {
                ...job,
                matchedSkills,
                matchScore: matchedSkills.length,
                locationPriority,
            };
        })
        .sort((a, b) =>
            b.locationPriority - a.locationPriority ||
            b.matchScore - a.matchScore
        );
}

// ======================================
// FORMAT OPPORTUNITY RESULTS
// ======================================

function formatOpportunities(jobs) {
    if (!jobs.length) {
        return `
# 🎯 No matching opportunities found

I searched the available free public job feeds, but no
matching internships or fresher-level jobs were found.

Try searching again later or broadening your preferences.

**Sources checked:** Remotive, Arbeitnow and Remote OK.

Note: These feeds do not cover every Indian employer.
Nagpur and Pune openings may not always appear.
`;
    }

    const internships = jobs.filter(
        job => job.jobType === "Internship"
    ).length;

    const fresherJobs = jobs.filter(
        job => job.jobType === "Fresher"
    ).length;

    const results = jobs.slice(0, 15);

    let reply = `
# 🎯 Career opportunities for you

I searched free public job feeds and found **${jobs.length} matching listings**.

- **Internships:** ${internships}
- **Fresher jobs:** ${fresherJobs}

India-relevant and profile-matching listings are prioritized.

`;

    results.forEach((job, index) => {
        reply += `
### ${index + 1}. ${job.title}

- **Opportunity type:** ${job.jobType}
- **Company:** ${job.company}
- **Location:** ${job.location}
- **Work mode:** ${job.remote ? "Remote (verify country eligibility)" : "As listed"}
- **Profile skill matches:** ${
            job.matchedSkills.length
                ? job.matchedSkills.join(", ")
                : "Not established from the available profile and listing data"
        }
- **Posted:** ${
            job.date
                ? new Date(job.date).toLocaleDateString("en-IN")
                : "Not provided"
        }
- **Source:** ${job.source}

[View original listing and application details](${job.url})

`;
    });

    reply += `
---

**Important:**

- Remotive listings may be delayed by up to 24 hours.
- Arbeitnow is primarily Europe-focused.
- Remote OK listings must be checked for country eligibility.
- A listing appearing in a feed does not guarantee the employer is still accepting applications.
- Check the original listing for eligibility, deadlines and application instructions.
`;

    return reply;
}

// ======================================
// HEALTH CHECK
// ======================================

app.get("/api/health", (req, res) => {
    res.json({
        status: "success",
        message: "Pip is online!",
        opportunitiesEnabled: true,
        sources: ["Remotive", "Arbeitnow", "Remote OK"],
    });
});

// ======================================
// OPPORTUNITIES ENDPOINT
// ======================================

app.post("/api/opportunities", async(req, res) => {
    try {
        const profile = req.body.profile || {};

        const type = req.body.type || "all";
        const location = String(req.body.location || "").toLowerCase();

        const jobs = await getOpportunities(
            req.body.refresh === true
        );

        let filteredJobs = jobs;

        if (type === "internship" || type === "fresher") {
            filteredJobs = filteredJobs.filter(
                job => job.jobType.toLowerCase() ===
                (type === "internship" ? "internship" : "fresher")
            );
        }

        if (location) {
            filteredJobs = filteredJobs.filter(job =>
                String(job.location).toLowerCase().includes(location)
            );
        }

        const rankedJobs = rankOpportunities(
            filteredJobs,
            profile
        );

        return res.json({
            success: true,
            count: rankedJobs.length,
            opportunities: rankedJobs.slice(0, 50),
            reply: formatOpportunities(rankedJobs),
        });

    } catch (error) {
        console.error("Opportunities API error:", error);

        return res.status(500).json({
            success: false,
            error: "Unable to search opportunities right now.",
        });
    }
});

// ======================================
// BACKWARD-COMPATIBLE INTERNSHIP ENDPOINT
// ======================================

app.post("/api/internships", async(req, res) => {
    try {
        const profile = req.body.profile || {};

        const jobs = await getOpportunities();

        const internships = jobs.filter(
            job => job.jobType === "Internship"
        );

        const rankedJobs = rankOpportunities(
            internships,
            profile
        );

        return res.json({
            success: true,
            count: rankedJobs.length,
            internships: rankedJobs.slice(0, 10),
            reply: formatOpportunities(rankedJobs),
        });

    } catch (error) {
        console.error("Internship API error:", error);

        return res.status(500).json({
            success: false,
            error: "Unable to search internships right now.",
        });
    }
});

// ======================================
// PIP CHAT ENDPOINT
// ======================================

app.post("/api/pip", async(req, res) => {
    try {
        const { message, profile } = req.body;

        if (
            typeof message !== "string" ||
            !message.trim()
        ) {
            return res.status(400).json({
                error: "Please enter a question.",
            });
        }

        const studentProfile =
            profile &&
            typeof profile === "object" &&
            !Array.isArray(profile) ?
            profile : {};

        console.log("Pip received:", message);

        const opportunityRequest =
            /\b(intern(ship)?s?|summer internship|fresher|freshers|entry.level|graduate jobs?|junior jobs?|trainee|job opportunities|job openings|find jobs|search jobs|openings)\b/i
            .test(message);

        if (opportunityRequest) {
            const jobs = await getOpportunities();

            const rankedJobs = rankOpportunities(
                jobs,
                studentProfile
            );

            return res.json({
                reply: formatOpportunities(rankedJobs),
                count: rankedJobs.length,
                opportunities: rankedJobs.slice(0, 15),
            });
        }

        // Normal Gemini-powered career conversation.

        const personalizedPrompt = `
STUDENT CAREER PROFILE:

${JSON.stringify(studentProfile, null, 2)}

STUDENT QUESTION:

${message.trim()}

Use the saved profile to personalize your answer.
Do not ask questions already answered in the profile.
Never invent facts about the student's experience.
`;

        const response = await ai.models.generateContent({
            model: "gemini-3.5-flash-lite",
            contents: personalizedPrompt,
            config: {
                systemInstruction: SYSTEM_PROMPT,
                temperature: 0.5,
                maxOutputTokens: 1800,
            },
        });

        const reply =
            typeof response.text === "string" ?
            response.text.trim() :
            "";

        if (!reply) {
            throw new Error("Gemini returned an empty response.");
        }

        return res.json({ reply });

    } catch (error) {
        console.error("Pip API error:", error);

        return res.status(500).json({
            error: error.message ||
                "Pip could not generate a response.",
        });
    }
});

// ======================================
// START SERVER
// ======================================

app.listen(PORT, () => {
    console.log("-----------------------------------");
    console.log("PIPLINE BACKEND STARTED");
    console.log("Opportunity search: ENABLED");
    console.log("Sources: Remotive, Arbeitnow, Remote OK");
    console.log(`Server: http://localhost:${PORT}`);
    console.log("-----------------------------------");
});