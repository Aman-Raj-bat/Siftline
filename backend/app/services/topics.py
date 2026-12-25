"""The topic list, and rule-based tagging that works without AI.

Rules run on every item at collection time, so Discover and Trends are useful even when
Ollama is off. When an item is analysed, the model picks from this same list and its
choice replaces the rule-based tags.
"""

import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ContentTopic, Topic


@dataclass(frozen=True)
class TopicRule:
    slug: str
    name: str
    description: str
    pattern: re.Pattern[str]
    arxiv: tuple[str, ...] = ()


def _t(slug: str, name: str, description: str, words: str, *arxiv: str) -> TopicRule:
    return TopicRule(slug, name, description, re.compile(rf"\b(?:{words})\b", re.I), arxiv)


TOPICS: tuple[TopicRule, ...] = (
    _t("ai-agents", "AI Agents", "Autonomous and tool-using AI systems",
       r"ai agents?|agentic|coding agents?|multi-?agents?|llm agents?|autonomous agents?|mcp|model context protocol|tool[- ]use|agents? (?:framework|sdk|harness|skills?|memory)|ai-agents?|subagents?|claude code|codex"),
    _t("language-models", "Language Models", "Large language models and how they are built",
       r"llms?|language models?|gpt-?\d\S*|chatgpt|claude|gemini|llama|mistral|qwen\S*|deepseek\S*|transformers?|prompt(?:ing|s)?|fine-?tun(?:e|ed|ing)|tokeni[sz](?:er|ation)|rag|retrieval[- ]augmented|chain-of-thought|in-context learning", "cs.CL"),
    _t("machine-learning", "Machine Learning", "Training methods, models and theory",
       r"machine learning|deep learning|neural networks?|reinforcement learning|diffusion models?|gradient|pytorch|tensorflow|embeddings?|self-supervised|representation learning|training data|classifiers?|benchmark(?:s|ing)?", "cs.LG", "stat.ML", "cs.NE"),
    _t("computer-vision", "Computer Vision", "Images, video and visual understanding",
       r"computer vision|image (?:generation|classification|segmentation|editing)|object detection|video (?:generation|understanding)|text-to-(?:image|video)|vision[- ]language|ocr|gaussian splatting|multimodal", "cs.CV"),
    _t("robotics", "Robotics", "Robots, control and embodied systems",
       r"robot(?:s|ics?)?|humanoids?|drones?|autonomous (?:driving|vehicles?)|self-driving|manipulation|embodied", "cs.RO"),
    _t("speech-audio", "Speech & Audio", "Speech, music and sound",
       r"speech|text-to-speech|tts|voice|audio|music|podcasts?|transcription", "cs.SD", "eess.AS"),
    _t("ai-safety", "AI Safety & Policy", "Alignment, evaluation and AI regulation",
       r"ai safety|alignment|jailbreak\w*|red[- ]team\w*|guardrails?|interpretability|hallucinations?|ai act|ai (?:policy|regulation|governance)|superintelligence"),
    _t("developer-tools", "Developer Tools", "Editors, CLIs, build systems and workflow",
       r"developer tools?|dev ?tools?|cli|command[- ]line|terminals?|ides?|vs ?code|neovim|vim|emacs|compilers?|debugg(?:er|ing)|linters?|git|github|ci/cd|testing|sdks?|code review|refactor\w*|code generation", "cs.SE"),
    _t("programming-languages", "Programming Languages", "Languages, runtimes and type systems",
       r"rust|golang|python|typescript|javascript|java|kotlin|swift|zig|c\+\+|haskell|ocaml|elixir|ruby|php|lisp|webassembly|wasm|type systems?|programming languages?|garbage collect\w*", "cs.PL"),
    _t("web-development", "Web Development", "Browsers, frameworks and front-end work",
       r"web development|front-?end|react|next\.?js|vue|svelte|css|html|browsers?|chrome|firefox|node\.?js|bun|deno|web ?apps?|http/\d|tailwind\w*"),
    _t("open-source", "Open Source", "Open projects, licences and communities",
       r"open[- ]?sourc\w+|foss|libre|self-?host\w*|apache foundation|linux foundation|maintainers?|gpl|mit licen[cs]e"),
    _t("databases", "Databases & Data", "Storage, queries and data engineering",
       r"databases?|sql|sqlite|postgres\w*|mysql|duckdb|redis|kafka|data (?:engineering|pipelines?|warehouse)|query (?:engine|planner)|vector (?:search|database|store)s?|knowledge graphs?", "cs.DB", "cs.IR"),
    _t("cloud-infrastructure", "Cloud & Infrastructure", "Servers, containers and operations",
       r"cloud|kubernetes|k8s|docker|containers?|serverless|aws|azure|cloudflare|terraform|observability|devops|sre|data ?cent(?:er|re)s?|distributed systems?|load balanc\w*|outages?", "cs.DC"),
    _t("security-privacy", "Security & Privacy", "Vulnerabilities, defence and personal data",
       r"security|vulnerabilit\w+|exploits?|malware|ransomware|cve(?:-\d+\S*)?|encrypt\w*|cryptograph\w*|privacy|breach\w*|phishing|zero-day|hack(?:ers?|ed)|surveillance|passwords?|backdoors?", "cs.CR"),
    _t("hardware-chips", "Hardware & Chips", "Processors, devices and electronics",
       r"gpus?|cpus?|chips?|semiconductors?|nvidia|amd|intel|arm64|risc-v|fpga|hardware|raspberry pi|arduino|esp32|microcontrollers?|tsmc|apple silicon", "cs.AR"),
    _t("operating-systems", "Operating Systems", "Kernels, desktops and system software",
       r"linux|kernel|windows \d+|macos|bsd|freebsd|unix|ubuntu|debian|nixos|systemd|operating systems?|filesystems?", "cs.OS"),
    _t("mobile", "Mobile", "Phones, tablets and their apps",
       r"ios|iphones?|ipad|android|smartphones?|mobile apps?|app store|pixel \d+"),
    _t("startups-business", "Startups & Business", "Companies, funding and markets",
       r"startups?|founders?|funding|venture capital|vcs?|acqui(?:res?|red|sition)|ipo|y combinator|layoffs?|revenue|saas|antitrust|ceo|billion"),
    _t("science", "Science", "Physics, chemistry and general research",
       r"physics|physicists?|chemistry|quantum|materials science|scientists?|astronom\w*|experiments?|particle", "quant-ph", "cond-mat", "hep-th", "astro-ph"),
    _t("space", "Space", "Spaceflight and exploration",
       r"nasa|spacex|rockets?|satellites?|orbit(?:al)?|spacecraft|telescopes?|mars|moon|lunar|starship|galax(?:y|ies)|exoplanets?"),
    _t("health-biology", "Health & Biology", "Medicine, genetics and life science",
       r"health\w*|medic(?:al|ine)|clinical|disease|cancer|drugs?|vaccin\w+|dna|genom\w+|genes?|proteins?|biolog\w+|brain|patients?|neuroscience", "q-bio"),
    _t("climate-energy", "Climate & Energy", "Environment, power and transport",
       r"climate|carbon|emissions?|solar|nuclear|energy|batter(?:y|ies)|electric (?:cars?|vehicles?)|evs?|renewables?|power grid|wind farms?"),
    _t("mathematics", "Mathematics", "Proofs, algorithms and theory",
       r"mathemat\w+|theorems?|proofs?|algebra|geometry|number theory|statistics|combinatori\w+|lean 4|algorithms?", "math", "cs.DS"),
    _t("games", "Games", "Games, engines and graphics",
       r"(?:video )?games?|gaming|gamedev|unreal engine|unity|godot|steam|nintendo|playstation|xbox|emulators?|doom|ray tracing|shaders?", "cs.GR"),
    _t("design", "Design", "Interfaces, type and visual craft",
       r"ux|ui|user interfaces?|typograph\w*|fonts?|figma|design systems?|accessibility|graphic design|human-computer", "cs.HC"),
    _t("society-policy", "Society & Policy", "Law, government and culture",
       r"laws?|legislation|governments?|courts?|regulat\w+|elections?|congress|european union|eu|copyright|lawsuits?|education|schools?|censorship", "cs.CY"),
    _t("finance", "Finance & Crypto", "Money, markets and digital currency",
       r"financ\w+|bitcoin|crypto(?:currency|currencies)?|blockchain|ethereum|stock market|trading|banks?|inflation|payments?|fintech", "q-fin"),
)
BY_SLUG = {t.slug: t for t in TOPICS}
TOPIC_NAMES = [t.name for t in TOPICS]
MAX_TOPICS = 3


def classify(title: str, body: str = "", tags: list[str] | None = None,
             categories: list[str] | None = None) -> list[str]:
    """Return up to three topic slugs, strongest first. Title matches count most."""
    tag_text = " ; ".join(t.replace("-", " ") + " ; " + t for t in tags or [])
    scored: list[tuple[int, int, str]] = []
    for order, topic in enumerate(TOPICS):
        score = 3 * len({m.lower() for m in topic.pattern.findall(title)})
        score += 2 * len({m.lower() for m in topic.pattern.findall(tag_text)})
        score += min(4, len({m.lower() for m in topic.pattern.findall(body[:5000])}))
        for position, category in enumerate(categories or []):
            if any(category == c or category.startswith(f"{c}.") for c in topic.arxiv):
                score += 5 if position == 0 else 3
        if score >= 2:
            scored.append((-score, order, topic.slug))
    scored.sort()
    # Keep only topics reasonably close to the strongest match, to limit noise.
    return [slug for s, _, slug in scored[:MAX_TOPICS] if -s * 3 >= -scored[0][0]]


def sync_topics(db: Session) -> None:
    """Insert or update the topic rows at startup."""
    existing = {t.slug: t for t in db.scalars(select(Topic))}
    for rule in TOPICS:
        row = existing.get(rule.slug)
        if row is None:
            db.add(Topic(slug=rule.slug, name=rule.name, description=rule.description))
        else:
            row.name, row.description = rule.name, rule.description
    db.commit()


def topic_ids(db: Session) -> dict[str, int]:
    return {slug: id_ for slug, id_ in db.execute(select(Topic.slug, Topic.id))}


def make_links(slugs: list[str], ids: dict[str, int], origin: str) -> list[ContentTopic]:
    return [ContentTopic(topic_id=ids[s], origin=origin) for s in dict.fromkeys(slugs) if s in ids]
