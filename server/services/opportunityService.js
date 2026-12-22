import { supabase, isSupabaseConfigured, isMissingTableError } from "../config/supabase.js";
import { seedOpportunities } from "../data/seedOpportunities.js";
import {
    compareSkills,
    extractSkillsFromText,
    normalizeSkillList,
} from "./skillMatchService.js";

const REMOTIVE_API = "https://remotive.com/api/remote-jobs";
const ARBEITNOW_API = "https://www.arbeitnow.com/api/job-board-api";
const REMOTEOK_API = "https://remoteok.com/api";

const CACHE_DURATION = 6 * 60 * 60 * 1000;
let cachedOpportunities = [];
let lastFetchTime = 0;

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
    ]
        .join(" ")
        .toLowerCase();
    const text = `${title} ${tags}`;

    if (/\bhackathon\b|\bcoding challenge\b/.test(text)) {
        return "Hackathon";
    }

    if (
        /\bintern(ship)?\b|\bsummer intern\b|\bwinter intern\b|\bco-op\b/.test(
            text
        )
    ) {
        return "Internship";
    }

    if (
        /\bfresher\b|\bgraduate\b|\bentry.level\b|\bjunior\b|\btrainee\b|\bnew grad\b|\bgraduate trainee\b/.test(
            text
        )
    ) {
        return "Fresher";
    }

    return null;
}

export function getLocationPriority(location = "", remote = false) {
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
    const date = unixSeconds
        ? new Date(Number(value) * 1000)
        : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeJob(job, source) {
    const description = cleanText(job.description || "").slice(0, 1200);
    const tags = safeArray(job.tags).map(String).filter(Boolean);
    const extractedSkills = extractSkillsFromText(
        `${job.title || ""} ${description} ${tags.join(" ")}`
    );
    const providedSkills = normalizeSkillList(job.requiredSkills || []);
    const requiredSkills =
        providedSkills.length > 0 ? providedSkills : extractedSkills;

    return {
        id: job.id || null,
        title: job.title || "Untitled opportunity",
        company: job.company || "Company not specified",
        location: job.location || "Not specified",
        url: job.url || "",
        date: job.date || null,
        source,
        sourceUrl: job.sourceUrl || job.url || "",
        description,
        tags,
        requiredSkills,
        remote: Boolean(job.remote),
        jobType:
            job.jobType ||
            classifyJob({
                title: job.title,
                tags,
            }),
    };
}

function mapSupabaseRow(row) {
    return {
        id: row.id,
        title: row.title,
        company: row.company,
        location: row.location,
        url: row.url,
        date: row.posted_at || row.created_at,
        source: row.source,
        sourceUrl: row.source_url || row.url,
        description: row.description || "",
        tags: safeArray(row.tags),
        requiredSkills: safeArray(row.required_skills),
        remote: Boolean(row.remote),
        jobType: row.job_type,
        deadline: row.deadline || null,
        isActive: row.is_active !== false,
    };
}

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
            .map(job =>
                normalizeJob(
                    {
                        title: job.title,
                        company: job.company_name,
                        location: job.candidate_required_location || "Remote",
                        url: job.url,
                        date: parseDate(job.publication_date),
                        description: job.description,
                        tags: [job.category, job.job_type].filter(Boolean),
                        remote: true,
                    },
                    "Remotive"
                )
            )
            .filter(job => job.jobType && job.url);
    } catch (error) {
        console.error("Remotive error:", error.message);
        return [];
    }
}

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
            .map(job =>
                normalizeJob(
                    {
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
                    },
                    "Arbeitnow"
                )
            )
            .filter(
                job =>
                    job.jobType &&
                    job.url &&
                    getLocationPriority(job.location, job.remote) > 0
            );
    } catch (error) {
        console.error("Arbeitnow error:", error.message);
        return [];
    }
}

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
                // Fixed optional chaining syntax bug from original server/index.js
                const url = job.url?.startsWith("http")
                    ? job.url
                    : `https://remoteok.com${job.url || ""}`;

                return normalizeJob(
                    {
                        title: job.position,
                        company: job.company,
                        location: job.location || "Remote (check eligibility)",
                        url,
                        date: parseDate(job.date),
                        description: job.description,
                        tags: safeArray(job.tags),
                        remote: true,
                    },
                    "Remote OK"
                );
            })
            .filter(job => job.jobType && job.url);
    } catch (error) {
        console.error("Remote OK error:", error.message);
        return [];
    }
}

/**
 * Fetches live opportunities from public feeds, deduplicates by URL,
 * and caches in memory. Optionally includes curated seed opportunities.
 */
export async function fetchAllOpportunities({
    forceRefresh = false,
    includeSeed = true,
} = {}) {
    const now = Date.now();

    if (
        !forceRefresh &&
        cachedOpportunities.length > 0 &&
        now - lastFetchTime < CACHE_DURATION
    ) {
        return cachedOpportunities;
    }

    const [remotiveJobs, arbeitnowJobs, remoteOKJobs] = await Promise.all([
        fetchRemotive(),
        fetchArbeitnow(),
        fetchRemoteOK(),
    ]);

    const combined = [
        ...remotiveJobs,
        ...arbeitnowJobs,
        ...remoteOKJobs,
        ...(includeSeed
            ? seedOpportunities.map(job => normalizeJob(job, job.source || "Seed"))
            : []),
    ];

    const uniqueJobs = [
        ...new Map(
            combined.filter(job => job.url).map(job => [job.url, job])
        ).values(),
    ];

    cachedOpportunities = uniqueJobs;
    lastFetchTime = now;
    return uniqueJobs;
}

/**
 * Upserts collected opportunities into Supabase when configured.
 */
export async function syncOpportunitiesToSupabase(jobs = []) {
    if (!isSupabaseConfigured) {
        return { synced: 0, skipped: true, reason: "Supabase not configured." };
    }

    const rows = jobs
        .filter(job => job.url && job.title && job.jobType)
        .map(job => ({
            title: job.title,
            company: job.company || "Company not specified",
            location: job.location || "Not specified",
            url: job.url,
            source: job.source || "Manual",
            source_url: job.sourceUrl || job.url,
            job_type: job.jobType,
            remote: Boolean(job.remote),
            description: job.description || "",
            tags: safeArray(job.tags),
            required_skills: safeArray(job.requiredSkills),
            posted_at: job.date || null,
            is_active: true,
        }));

    if (rows.length === 0) {
        return { synced: 0, skipped: false };
    }

    const { error } = await supabase
        .from("opportunities")
        .upsert(rows, { onConflict: "url" });

    if (error) {
        if (isMissingTableError(error)) {
            return {
                synced: 0,
                skipped: true,
                reason: "opportunities table not created yet. Apply server/supabase/schema.sql.",
            };
        }
        throw error;
    }

    return { synced: rows.length, skipped: false };
}

/**
 * Queries opportunities from Supabase first (when available and non-empty),
 * falling back to live/seed cache so endpoints always work cleanly.
 */
export async function getOpportunities({
    forceRefresh = false,
    includeSeed = true,
} = {}) {
    if (!forceRefresh && isSupabaseConfigured) {
        const { data, error } = await supabase
            .from("opportunities")
            .select("*")
            .eq("is_active", true)
            .order("posted_at", { ascending: false, nullsFirst: false })
            .limit(200);

        if (!error && Array.isArray(data) && data.length > 0) {
            return data.map(mapSupabaseRow);
        }
    }

    return fetchAllOpportunities({ forceRefresh, includeSeed });
}

export async function getOpportunityById(id) {
    if (isSupabaseConfigured) {
        const { data, error } = await supabase
            .from("opportunities")
            .select("*")
            .eq("id", id)
            .single();

        if (!error && data) {
            return mapSupabaseRow(data);
        }
    }
    return null;
}

/**
 * Filters opportunities by type, location, remote flag, source, and text search.
 */
export function filterOpportunities(jobs, filters = {}) {
    const type = String(filters.type || "all").toLowerCase();
    const location = String(filters.location || "").toLowerCase().trim();
    const source = String(filters.source || "").toLowerCase().trim();
    const search = String(filters.search || "").toLowerCase().trim();
    const remoteFilter =
        filters.remote === true || filters.remote === "true"
            ? true
            : filters.remote === false || filters.remote === "false"
            ? false
            : null;

    return jobs.filter(job => {
        if (
            type &&
            type !== "all" &&
            String(job.jobType || "").toLowerCase() !== type
        ) {
            return false;
        }

        if (
            location &&
            !String(job.location || "").toLowerCase().includes(location)
        ) {
            return false;
        }

        if (
            source &&
            !String(job.source || "").toLowerCase().includes(source)
        ) {
            return false;
        }

        if (remoteFilter !== null && Boolean(job.remote) !== remoteFilter) {
            return false;
        }

        if (search) {
            const haystack = [
                job.title,
                job.company,
                job.location,
                job.description,
                ...safeArray(job.tags),
                ...safeArray(job.requiredSkills),
            ]
                .join(" ")
                .toLowerCase();
            if (!haystack.includes(search)) {
                return false;
            }
        }

        return true;
    });
}

/**
 * Ranks opportunities by location priority and profile skill overlap.
 */
export function rankOpportunities(jobs, profile = {}) {
    const explicitSkills = Array.isArray(profile?.skills)
        ? profile.skills
        : [];
    const extractedProfileSkills = extractSkillsFromText(
        JSON.stringify(profile || {})
    );
    const userSkills = normalizeSkillList([
        ...explicitSkills,
        ...extractedProfileSkills,
    ]);

    return jobs
        .map(job => {
            const requiredSkills =
                safeArray(job.requiredSkills).length > 0
                    ? job.requiredSkills
                    : extractSkillsFromText(
                          `${job.title} ${job.description} ${safeArray(job.tags).join(" ")}`
                      );

            const match = compareSkills(userSkills, requiredSkills);
            const locationPriority = getLocationPriority(
                job.location,
                job.remote
            );

            return {
                ...job,
                requiredSkills,
                matchedSkills: match.matchedSkills,
                missingSkills: match.missingSkills,
                matchPercentage: match.matchPercentage,
                matchScore: match.matchedSkills.length,
                locationPriority,
            };
        })
        .sort(
            (a, b) =>
                b.locationPriority - a.locationPriority ||
                b.matchPercentage - a.matchPercentage ||
                b.matchScore - a.matchScore
        );
}

/**
 * Formats opportunity results as friendly Markdown for Ask Pip replies.
 */
export function formatOpportunities(jobs) {
    if (!jobs.length) {
        return `
# 🎯 No matching opportunities found

I searched the available opportunities and public job feeds, but no matching listings were found.

Try broadening your filters or checking back later.

**Sources checked:** Remotive, Arbeitnow, Remote OK, and Pipline Seed Catalog.
`;
    }

    const internships = jobs.filter(job => job.jobType === "Internship").length;
    const fresherJobs = jobs.filter(job => job.jobType === "Fresher").length;
    const hackathons = jobs.filter(job => job.jobType === "Hackathon").length;
    const results = jobs.slice(0, 15);

    let reply = `
# 🎯 Career opportunities for you

I found **${jobs.length} matching listings**.

- **Internships:** ${internships}
- **Fresher jobs:** ${fresherJobs}
- **Hackathons:** ${hackathons}

India-relevant and profile-matching listings are prioritized.
`;

    results.forEach((job, index) => {
        reply += `
### ${index + 1}. ${job.title}

- **Opportunity type:** ${job.jobType}
- **Company:** ${job.company}
- **Location:** ${job.location}
- **Work mode:** ${job.remote ? "Remote (verify country eligibility)" : "As listed"}
- **Skill match:** ${job.matchPercentage ?? 0}% (${
            job.matchedSkills?.length
                ? job.matchedSkills.join(", ")
                : "No direct matches detected"
        })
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
- Always verify deadlines and eligibility on the original listing.
`;

    return reply;
}
