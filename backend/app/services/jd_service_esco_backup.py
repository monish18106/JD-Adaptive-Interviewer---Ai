import csv
import re
from pathlib import Path
from functools import lru_cache
from collections import defaultdict

from rapidfuzz import fuzz, process


# backend/data directory
DATA_DIR = Path(__file__).resolve().parents[2] / "data"


def read_csv(filename):
    path = DATA_DIR / filename

    if not path.exists():
        raise FileNotFoundError(f"ESCO dataset not found: {path}")

    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def split_labels(value):
    if not value:
        return []

    return [
        item.strip()
        for item in re.split(r"[\n\r|;]", value)
        if item.strip()
    ]


def normalize(text):
    text = (text or "").lower()
    text = text.replace("&", " and ")
    text = re.sub(r"[^a-z0-9+#.]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def contains_phrase(text, phrase):
    phrase = normalize(phrase)

    if not phrase:
        return False

    pattern = (
        r"(?<![a-z0-9])"
        + re.escape(phrase)
        + r"(?![a-z0-9])"
    )

    return re.search(pattern, text) is not None


def unique_items(items):
    result = []
    seen = set()

    for item in items:
        key = normalize(item)

        if key and key not in seen:
            seen.add(key)
            result.append(item)

    return result


class ESCOEngine:

    def __init__(self):
        print("Loading ESCO datasets...")

        self.skills = {}
        self.skill_alias_index = defaultdict(set)

        self.occupations = {}
        self.occupation_alias_index = defaultdict(set)

        self.occupation_skills = defaultdict(
            lambda: {"essential": [], "optional": []}
        )

        self.skill_relations = defaultdict(list)
        self.hierarchy = {}

        self._load_skills()
        self._load_occupations()
        self._load_occupation_relations()
        self._load_skill_relations()
        self._load_hierarchy()

        # Precompute occupation aliases for fuzzy matching.
        self.occupation_aliases = list(
            self.occupation_alias_index.keys()
        )

        print(
            f"ESCO loaded: {len(self.skills)} skills, "
            f"{len(self.occupations)} occupations"
        )

    # --------------------------------------------------
    # LOAD SKILLS
    # --------------------------------------------------

    def _load_skills(self):
        rows = read_csv("skills_en.csv")

        for row in rows:
            uri = row.get("conceptUri", "").strip()

            if not uri:
                continue

            skill = {
                "uri": uri,
                "preferred_label": row.get(
                    "preferredLabel", ""
                ).strip(),
                "skill_type": row.get("skillType", ""),
                "description": row.get("description", ""),
                "definition": row.get("definition", ""),
                "scope_note": row.get("scopeNote", ""),
                "alt_labels": split_labels(
                    row.get("altLabels", "")
                ),
                "hidden_labels": split_labels(
                    row.get("hiddenLabels", "")
                )
            }

            self.skills[uri] = skill

            labels = [
                skill["preferred_label"],
                *skill["alt_labels"],
                *skill["hidden_labels"]
            ]

            for label in labels:
                key = normalize(label)

                if len(key) >= 2:
                    self.skill_alias_index[key].add(uri)

    # --------------------------------------------------
    # LOAD OCCUPATIONS
    # --------------------------------------------------

    def _load_occupations(self):
        rows = read_csv("occupations_en.csv")

        for row in rows:
            uri = row.get("conceptUri", "").strip()

            if not uri:
                continue

            occupation = {
                "uri": uri,
                "preferred_label": row.get(
                    "preferredLabel", ""
                ).strip(),
                "description": row.get("description", ""),
                "definition": row.get("definition", ""),
                "alt_labels": split_labels(
                    row.get("altLabels", "")
                ),
                "hidden_labels": split_labels(
                    row.get("hiddenLabels", "")
                ),
                "isco_group": row.get("iscoGroup", ""),
                "code": row.get("code", "")
            }

            self.occupations[uri] = occupation

            labels = [
                occupation["preferred_label"],
                *occupation["alt_labels"],
                *occupation["hidden_labels"]
            ]

            for label in labels:
                key = normalize(label)

                if len(key) >= 2:
                    self.occupation_alias_index[key].add(uri)

    # --------------------------------------------------
    # LOAD OCCUPATION-SKILL RELATIONS
    # --------------------------------------------------

    def _load_occupation_relations(self):
        rows = read_csv("occupationSkillRelations_en.csv")

        for row in rows:
            occupation_uri = row.get(
                "occupationUri", ""
            ).strip()

            skill_uri = row.get("skillUri", "").strip()

            relation = row.get(
                "relationType", ""
            ).strip().lower()

            if (
                occupation_uri not in self.occupations
                or skill_uri not in self.skills
            ):
                continue

            if relation not in ("essential", "optional"):
                continue

            current = self.occupation_skills[occupation_uri][relation]

            if skill_uri not in current:
                current.append(skill_uri)

    # --------------------------------------------------
    # LOAD SKILL RELATIONS
    # --------------------------------------------------

    def _load_skill_relations(self):
        rows = read_csv("skillSkillRelations_en.csv")

        for row in rows:
            original = row.get(
                "originalSkillUri", ""
            ).strip()

            related = row.get(
                "relatedSkillUri", ""
            ).strip()

            relation = row.get(
                "relationType", ""
            ).strip().lower()

            if (
                original not in self.skills
                or related not in self.skills
                or original == related
            ):
                continue

            # Original -> related
            self.skill_relations[original].append({
                "skill_uri": related,
                "relation_type": relation
            })

            # Related -> original
            self.skill_relations[related].append({
                "skill_uri": original,
                "relation_type": relation
            })

    # --------------------------------------------------
    # LOAD SKILL HIERARCHY
    # --------------------------------------------------

    def _load_hierarchy(self):
        rows = read_csv("skillsHierarchy_en.csv")

        for row in rows:
            levels = []

            for level in range(4):
                uri = row.get(
                    f"Level {level} URI", ""
                ).strip()

                label = row.get(
                    f"Level {level} preferred term", ""
                ).strip()

                levels.append({
                    "uri": uri,
                    "label": label
                })

            # Map each URI only to its own hierarchy path.
            for index, item in enumerate(levels):
                uri = item["uri"]

                if not uri:
                    continue

                path = [
                    level["label"]
                    for level in levels[:index + 1]
                    if level["label"]
                ]

                existing = self.hierarchy.get(uri, [])

                # Keep the most complete path if the URI
                # appears in more than one row.
                if len(path) > len(existing):
                    self.hierarchy[uri] = path

    # --------------------------------------------------
    # FIND DIRECT SKILLS IN JOB DESCRIPTION
    # --------------------------------------------------

    def find_direct_skills(self, text):
        normalized_text = normalize(text)
        matches = {}

        for alias, uris in self.skill_alias_index.items():

            if not contains_phrase(normalized_text, alias):
                continue

            # Prefer exact preferred-label matches over alternative
            # or hidden-label matches for the same phrase.
            preferred_matches = {
                uri
                for uri in uris
                if normalize(
                    self.skills[uri]["preferred_label"]
                ) == alias
            }

            selected_uris = (
                preferred_matches
                if preferred_matches
                else uris
            )

            for uri in selected_uris:
                skill = self.skills[uri]

                if uri not in matches:
                    matches[uri] = {
                        **skill,
                        "matched_terms": []
                    }

                matches[uri]["matched_terms"].append(alias)

        result = []

        for skill in matches.values():
            skill["matched_terms"] = unique_items(
                skill["matched_terms"]
            )

            skill["taxonomy_hierarchy"] = self.hierarchy.get(
                skill["uri"], []
            )

            result.append(skill)

        return sorted(
            result,
            key=lambda item: item["preferred_label"].lower()
        )

    # --------------------------------------------------
    # FIND OCCUPATION
    # --------------------------------------------------

    def find_occupation(self, job_role):
        query = normalize(job_role)

        if not query:
            return None

        # First: exact preferred, alternative or hidden label.
        exact_uris = self.occupation_alias_index.get(query, set())

        if exact_uris:
            # Deterministic result if multiple concepts share an alias.
            uri = sorted(exact_uris)[0]

            return {
                **self.occupations[uri],
                "match_score": 100.0,
                "match_type": "exact"
            }

        if not self.occupation_aliases:
            return None

        # Fuzzy search over all occupation aliases.
        candidates = process.extract(
            query,
            self.occupation_aliases,
            scorer=fuzz.WRatio,
            limit=50
        )

        # Keep the best score for each distinct occupation.
        occupation_scores = {}

        for alias, score, _ in candidates:
            for uri in self.occupation_alias_index[alias]:
                previous = occupation_scores.get(uri, 0)

                if score > previous:
                    occupation_scores[uri] = score

        ranked = sorted(
            occupation_scores.items(),
            key=lambda item: item[1],
            reverse=True
        )

        if not ranked:
            return None

        best_uri, best_score = ranked[0]

        # Reject weak fuzzy matches.
        if best_score < 85:
            return None

        # Reject ambiguous matches when another occupation
        # has a very similar score.
        if len(ranked) > 1:
            second_score = ranked[1][1]

            if best_score - second_score < 5:
                return None

        return {
            **self.occupations[best_uri],
            "match_score": round(float(best_score), 2),
            "match_type": "fuzzy"
        }

    # --------------------------------------------------
    # GET SKILLS LINKED TO AN OCCUPATION
    # --------------------------------------------------

    def get_occupation_skills(self, occupation_uri):
        relations = self.occupation_skills.get(
            occupation_uri,
            {"essential": [], "optional": []}
        )

        def serialize(uris):
            result = []
            seen = set()

            for uri in uris:
                if uri not in self.skills or uri in seen:
                    continue

                seen.add(uri)
                skill = self.skills[uri]

                result.append({
                    "uri": uri,
                    "preferred_label": skill["preferred_label"],
                    "skill_type": skill["skill_type"],
                    "description": skill["description"]
                })

            return result

        return {
            "essential": serialize(relations["essential"]),
            "optional": serialize(relations["optional"])
        }

    # --------------------------------------------------
    # GET RELATED SKILLS
    # --------------------------------------------------

    def get_related_skills(self, direct_skills):
        direct_uris = {
            skill["uri"] for skill in direct_skills
        }

        related = {}

        for uri in direct_uris:
            source_skill = self.skills[uri]

            for relation in self.skill_relations.get(uri, []):
                related_uri = relation["skill_uri"]

                if (
                    related_uri not in self.skills
                    or related_uri in direct_uris
                ):
                    continue

                if related_uri not in related:
                    skill = self.skills[related_uri]

                    related[related_uri] = {
                        "uri": related_uri,
                        "preferred_label": skill["preferred_label"],
                        "skill_type": skill["skill_type"],
                        "relation_type": relation["relation_type"],
                        "related_to": []
                    }

                related[related_uri]["related_to"].append(
                    source_skill["preferred_label"]
                )

        result = list(related.values())

        for item in result:
            item["related_to"] = unique_items(
                item["related_to"]
            )

        return sorted(
            result,
            key=lambda item: item["preferred_label"].lower()
        )[:20]


# --------------------------------------------------
# CACHED ESCO ENGINE
# --------------------------------------------------

@lru_cache(maxsize=1)
def get_esco_engine():
    return ESCOEngine()


# --------------------------------------------------
# EXTRACT RESPONSIBILITIES
# --------------------------------------------------

def extract_responsibilities(text):
    results = []

    # Extract bullet-point responsibilities.
    for line in text.splitlines():
        cleaned = line.strip()

        if re.match(r"^[-*•▪]\s+", cleaned):
            item = re.sub(
                r"^[-*•▪]\s+",
                "",
                cleaned
            ).strip()

            if len(item) >= 12:
                results.append(item)

    # Extract prose following responsibility headings.
    heading_pattern = re.compile(
        r"(?:responsibilities|key responsibilities|"
        r"what you will do|key duties)"
        r"\s*(?::|-)?\s*(?:include|involve|are)?\s*",
        re.IGNORECASE
    )

    matches = list(heading_pattern.finditer(text))

    for index, match in enumerate(matches):
        start = match.end()

        # Stop at the next recognized section heading.
        next_heading = re.search(
            r"\n\s*(?:requirements|qualifications|"
            r"required skills|preferred skills|"
            r"about us|benefits)\s*:?",
            text[start:],
            re.IGNORECASE
        )

        end = (
            start + next_heading.start()
            if next_heading
            else len(text)
        )

        # Do not consume the next responsibilities section.
        if index + 1 < len(matches):
            end = min(end, matches[index + 1].start())

        section = text[start:end].strip()

        # Remove bullet lines already extracted.
        section = re.sub(
            r"(?m)^\s*[-*•▪]\s+.*$",
            "",
            section
        )

        # Split prose into individual responsibility phrases.
        sentences = re.split(r"[.!?;\n]+", section)

        for sentence in sentences:
            sentence = sentence.strip(" ,:-")

            if not sentence:
                continue

            # Split comma-separated action lists.
            parts = re.split(
                r",\s*(?=[A-Za-z])|\s+and\s+(?=[a-z])",
                sentence,
                flags=re.IGNORECASE
            )

            for part in parts:
                part = part.strip(" ,:-")

                if len(part) >= 12:
                    results.append(part)

    return unique_items(results)[:30]

# --------------------------------------------------
# EXTRACT UNMATCHED TECHNICAL TERMS
# --------------------------------------------------

def extract_unmatched_terms(text, direct_skills):
    known = {
        normalize(term)
        for skill in direct_skills
        for term in [
            skill["preferred_label"],
            *skill["matched_terms"]
        ]
    }

    patterns = [
        # Examples: C++, C#, .NET, Node.js, CI/CD
        r"\b[A-Z][A-Z0-9]*(?:[./+#-][A-Z0-9]+)+\b",

        # Examples: REST API, JSON RPC, AWS S3
        r"\b[A-Z]{2,}(?:\s+[A-Z]{2,})*\b",

        # Examples: SpringBoot, TensorFlow-like technical names
        r"\b[A-Z][a-zA-Z0-9]*(?:[./+#-][A-Za-z0-9]+)+\b"
    ]

    candidates = []

    for pattern in patterns:
        candidates.extend(re.findall(pattern, text))

    result = []

    for term in unique_items(candidates):
        normalized_term = normalize(term)

        if normalized_term in known:
            continue

        # Avoid returning common standalone acronyms as skills.
        # Combined terms such as "REST API" are retained.
        if normalized_term in {
            "api",
            "rest",
            "html",
            "css",
            "sql"
        }:
            continue

        result.append(term)

    return result[:100]


# --------------------------------------------------
# MAIN JOB DESCRIPTION PROCESSOR
# --------------------------------------------------

def process_job_description(job_role, job_description):
    engine = get_esco_engine()

    direct_skills = engine.find_direct_skills(
        job_description
    )

    occupation = engine.find_occupation(job_role)

    occupation_skills = {
        "essential": [],
        "optional": []
    }

    if occupation:
        occupation_skills = engine.get_occupation_skills(
            occupation["uri"]
        )

    related_skills = engine.get_related_skills(
        direct_skills
    )

    responsibilities = extract_responsibilities(
        job_description
    )

    unmatched_terms = extract_unmatched_terms(
        job_description,
        direct_skills
    )

    return {
        "job_role": job_role.strip(),

        "occupation_match": (
            {
                "uri": occupation["uri"],
                "preferred_label": occupation["preferred_label"],
                "description": occupation["description"],
                "isco_group": occupation["isco_group"],
                "match_score": occupation["match_score"],
                "match_type": occupation["match_type"]
            }
            if occupation else None
        ),

        "direct_skills": direct_skills,

        "occupation_skills": occupation_skills,

        "related_skills": related_skills,

        "responsibilities": responsibilities,

        "unmatched_terms": unmatched_terms,

        "statistics": {
            "direct_skill_count": len(direct_skills),
            "essential_skill_count": len(
                occupation_skills["essential"]
            ),
            "optional_skill_count": len(
                occupation_skills["optional"]
            ),
            "related_skill_count": len(related_skills),
            "unmatched_term_count": len(unmatched_terms)
        }
    }