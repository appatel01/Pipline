import assert from "node:assert/strict";
import http from "node:http";
import {
    compareSkills,
    extractSkillsFromText,
    normalizeSkillList,
} from "../services/skillMatchService.js";
import { runDeterministicAtsChecks } from "../services/atsService.js";
import {
    filterOpportunities,
    rankOpportunities,
} from "../services/opportunityService.js";
import { seedOpportunities } from "../data/seedOpportunities.js";
import { parseJsonFromModel } from "../utils/json.js";
import app from "../server.js";

let passed = 0;

function check(name, fn) {
    return Promise.resolve()
        .then(fn)
        .then(() => {
            passed += 1;
            console.log(`PASS: ${name}`);
        });
}

async function requestJson(server, path, options = {}) {
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
        headers: { "Content-Type": "application/json", ...(options.headers || {}) },
        ...options,
    });
    const body = await res.json();
    return { status: res.status, body };
}

async function main() {
    await check("parseJsonFromModel handles fenced JSON", () => {
        const result = parseJsonFromModel('```json\n{"ok": true, "score": 88}\n```');
        assert.deepEqual(result, { ok: true, score: 88 });
    });

    await check("normalizeSkillList resolves aliases and deduplicates", () => {
        const result = normalizeSkillList(["JS", "ReactJS", "Node.js", "postgres", "javascript"]);
        assert.deepEqual(result, ["javascript", "react", "node", "postgresql"]);
    });

    await check("extractSkillsFromText detects skills accurately", () => {
        const skills = extractSkillsFromText("Built REST APIs with Node.js, Express, React, and PostgreSQL.");
        assert.ok(skills.includes("node"));
        assert.ok(skills.includes("express"));
        assert.ok(skills.includes("react"));
        assert.ok(skills.includes("postgresql"));
        assert.ok(skills.includes("rest api"));
    });

    await check("compareSkills returns matched, missing, and matchPercentage", () => {
        const res = compareSkills(
            ["js", "react", "git"],
            ["javascript", "react", "node", "sql"]
        );
        assert.deepEqual(res.matchedSkills, ["javascript", "react"]);
        assert.deepEqual(res.missingSkills, ["node", "sql"]);
        assert.equal(res.matchPercentage, 50);
    });

    await check("filterOpportunities and rankOpportunities work on seed data", () => {
        const internships = filterOpportunities(seedOpportunities, { type: "internship" });
        assert.ok(internships.length >= 2);
        const puneOnly = filterOpportunities(seedOpportunities, { location: "pune" });
        assert.equal(puneOnly.length, 1);

        const ranked = rankOpportunities(internships, { skills: ["react", "javascript", "node", "express"] });
        assert.ok(ranked[0].matchPercentage > 0);
        assert.ok(ranked[0].matchedSkills.length > 0);
    });

    await check("runDeterministicAtsChecks produces structured score and checks", () => {
        const sampleResume = `
        Aryan Sharma
        aryan@example.com | +91 9876543210 | github.com/aryan | linkedin.com/in/aryan

        Summary
        Computer Science student passionate about full stack web development.

        Education
        B.Tech in Computer Science, 2027

        Experience
        Software Intern - Built 4 REST APIs using Node.js and Express, improving response time by 35%.
        Implemented React dashboards for 200+ users and automated deployments with Docker.

        Projects
        Pipline Career Assistant - Developed with React, Vite, Express, and Supabase PostgreSQL.

        Skills
        JavaScript, React, Node.js, Express, PostgreSQL, SQL, Git, Docker
        `;
        const jd = "Looking for a Full Stack Intern skilled in React, Node.js, Express, PostgreSQL, Python, and AWS.";
        const ats = runDeterministicAtsChecks(sampleResume, jd);

        assert.ok(ats.overallScore >= 60 && ats.overallScore <= 100);
        assert.equal(ats.checks.hasEmail, true);
        assert.equal(ats.checks.hasPhone, true);
        assert.equal(ats.checks.hasLinkedInOrGithub, true);
        assert.ok(ats.checks.matchedKeywords.includes("react"));
        assert.ok(ats.checks.missingKeywords.includes("python"));
    });

    // HTTP smoke tests against ephemeral in-process Express server
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));

    try {
        await check("GET /api/health returns 200 and metadata", async () => {
            const { status, body } = await requestJson(server, "/api/health");
            assert.equal(status, 200);
            assert.equal(body.status, "success");
            assert.equal(body.opportunitiesEnabled, true);
        });

        await check("POST /api/skill-gap (deterministic mode) returns match JSON", async () => {
            const { status, body } = await requestJson(server, "/api/skill-gap", {
                method: "POST",
                body: JSON.stringify({
                    userSkills: ["javascript", "react", "git"],
                    requiredSkills: ["javascript", "react", "node", "sql"],
                    useAi: false,
                }),
            });
            assert.equal(status, 200);
            assert.equal(body.success, true);
            assert.equal(body.matchPercentage, 50);
            assert.deepEqual(body.missingSkills, ["node", "sql"]);
        });

        await check("POST /api/ats-score (deterministic mode) returns structured score", async () => {
            const { status, body } = await requestJson(server, "/api/ats-score", {
                method: "POST",
                body: JSON.stringify({
                    resumeText:
                        "Summary: CS student with React, Node.js, Express, and SQL skills. Email: test@example.com. Built 3 projects improving load time by 25%.",
                    jobDescription: "Seeking React, Node.js, and Docker experience.",
                    useAi: false,
                }),
            });
            assert.equal(status, 200);
            assert.equal(body.success, true);
            assert.equal(typeof body.overallScore, "number");
            assert.ok(body.breakdown && body.checks && body.feedback);
        });

        await check("POST /api/pip rejects empty message with 400", async () => {
            const { status, body } = await requestJson(server, "/api/pip", {
                method: "POST",
                body: JSON.stringify({ message: "   " }),
            });
            assert.equal(status, 400);
            assert.equal(body.success, false);
        });

        await check("Unknown route returns 404 JSON", async () => {
            const { status, body } = await requestJson(server, "/api/does-not-exist");
            assert.equal(status, 404);
            assert.equal(body.success, false);
        });
    } finally {
        await new Promise(resolve => server.close(resolve));
    }

    console.log(`\nAll ${passed} smoke tests passed!`);
}

main().catch(err => {
    console.error("Smoke test failed:", err);
    process.exit(1);
});
