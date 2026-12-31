"""Import Google Sheets XLSX values and owner-approved search annotations."""

import argparse
import csv
import io
import os
from collections import Counter
from decimal import Decimal
from pathlib import Path
from tempfile import NamedTemporaryFile
from xml.etree import ElementTree
from zipfile import ZipFile

NAMESPACE = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
SEARCH_AUTHORS = "Пошукові автори"
ADDITIONAL_CATEGORIES = "Додаткові рубрики"
GREEN_FILL = "FFD9EAD3"
RED_TEXT = "FFFF0000"
GENRE_TAGS = {"Інтерв'ю", "Рецензія"}
ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "chornomorska-catalog.csv"
STAGED_CATALOG = ROOT / "chornomorska-catalog.next.csv"
EDITORIAL_FIELDS = ("PDF", SEARCH_AUTHORS, ADDITIONAL_CATEGORIES)
ROW_FIELDS = ("Рік", "№ ", "(№)", "Сторінка", "Назва статті", "Автор")


def text_value(element):
    return "".join(node.text or "" for node in element.findall(".//s:t", NAMESPACE))


def red_text(element):
    parts = []
    for run in element.findall("s:r", NAMESPACE):
        color = run.find("s:rPr/s:color", NAMESPACE)
        if color is not None and color.get("rgb", "").upper() == RED_TEXT:
            parts.append(text_value(run))
    return "".join(parts)


def split_lines(value):
    lines = (line.strip() for line in value.splitlines())
    return list(dict.fromkeys(line for line in lines if line))


def read_cell_value(cell, shared_strings):
    cached_value = cell.find("s:v", NAMESPACE)
    cell_type = cell.get("t", "n")

    if cell_type == "s" and cached_value is not None:
        content = shared_strings[int(cached_value.text)]
        return text_value(content), content

    if cell_type == "inlineStr":
        content = cell.find("s:is", NAMESPACE)
        return text_value(content), content

    value = cached_value.text if cached_value is not None else ""
    if value and cell_type == "n":
        number = Decimal(value)
        if number == number.to_integral_value():
            value = str(int(number))
        else:
            value = format(number, "f")

    return value, None


def has_green_fill(cell, cell_styles, fills):
    style = cell_styles[int(cell.get("s", "0"))]
    fill = fills[int(style.get("fillId", "0"))]
    color = fill.find("s:patternFill/s:fgColor", NAMESPACE)
    return color is not None and color.get("rgb", "").upper() == GREEN_FILL


def read_sheet(source):
    with ZipFile(source) as archive:
        shared_strings = []
        if "xl/sharedStrings.xml" in archive.namelist():
            shared_strings = ElementTree.fromstring(
                archive.read("xl/sharedStrings.xml")
            )

        styles = ElementTree.fromstring(archive.read("xl/styles.xml"))
        sheet = ElementTree.fromstring(archive.read("xl/worksheets/sheet1.xml"))

    fills = styles.find("s:fills", NAMESPACE)
    cell_styles = styles.find("s:cellXfs", NAMESPACE)
    rows = []

    for source_row in sheet.findall("s:sheetData/s:row", NAMESPACE):
        cells = {}
        for cell in source_row.findall("s:c", NAMESPACE):
            value, content = read_cell_value(cell, shared_strings)
            column = "".join(
                character for character in cell.get("r") if character.isalpha()
            )
            cells[column] = {
                "value": value,
                "green": has_green_fill(cell, cell_styles, fills),
                "red": red_text(content) if content is not None else "",
            }

        if cells:
            rows.append(cells)

    return rows


def prepare_import(source):
    rows = read_sheet(source)
    if not rows:
        raise ValueError("The worksheet is empty")
    headers = {column: cell["value"] for column, cell in rows[0].items()}
    required = {
        "Автор",
        "Рубрика",
        "Назва статті",
        "Теги",
        "Рік",
        "№ ",
        "(№)",
        "Сторінка",
    }
    if not required.issubset(headers.values()):
        raise ValueError("The worksheet does not have the expected catalogue headers")

    tag_column = next(column for column, name in headers.items() if name == "Теги")
    records = []
    for cells in rows[1:]:
        record = {
            name: cells.get(column, {}).get("value", "")
            for column, name in headers.items()
        }
        if not any(record.values()):
            continue
        tags = cells.get(tag_column, {})
        categories = split_lines(tags.get("red", ""))
        authors = []
        if tags.get("green"):
            authors = [
                name
                for name in split_lines(tags.get("value", ""))
                if name not in categories and name not in GENRE_TAGS
            ]
        record[SEARCH_AUTHORS] = "\n".join(authors)
        record[ADDITIONAL_CATEGORIES] = "\n".join(categories)
        records.append(record)

    if not records:
        raise ValueError("The worksheet contains no publications")

    fields = list(headers.values())
    for field in (SEARCH_AUTHORS, ADDITIONAL_CATEGORIES):
        if field not in fields:
            fields.append(field)
    target = io.StringIO(newline="")
    writer = csv.DictWriter(target, fieldnames=fields)
    writer.writeheader()
    writer.writerows(records)
    return records, target.getvalue().encode("utf-8-sig")


def write_candidate(source, output, data, *, apply=False):
    output = Path(output)
    if Path(source).resolve() == output.resolve():
        raise ValueError("The source and output must be different files")

    if output.exists():
        if output.read_bytes() == data:
            return
        if not apply:
            raise FileExistsError(
                f"{output} already exists; choose a new --output or explicitly use --apply"
            )
        # Prepare the replacement completely before touching the existing catalog.
        with NamedTemporaryFile(dir=output.parent, delete=False) as temporary:
            temporary_path = Path(temporary.name)
            try:
                temporary.write(data)
                temporary.close()
                temporary_path.chmod(output.stat().st_mode)
                os.replace(temporary_path, output)
            finally:
                temporary_path.unlink(missing_ok=True)
    else:
        # Exclusive creation also protects against a file appearing after the check.
        with output.open("xb") as target:
            target.write(data)


def import_sheet(source, output, *, apply=False):
    records, data = prepare_import(source)
    write_candidate(source, output, data, apply=apply)
    return records


def editorial_values(rows, field):
    return Counter(
        tuple(row.get(name, "") for name in ROW_FIELDS) + (row[field],)
        for row in rows
        if row.get(field)
    )


def report_changes(reference, records):
    if not reference.exists():
        return
    with reference.open(encoding="utf-8-sig", newline="") as handle:
        previous = list(csv.DictReader(handle))

    print(f"Compared with {reference}: {len(previous)} -> {len(records)} publications")
    for field in EDITORIAL_FIELDS:
        old_values = editorial_values(previous, field)
        new_values = editorial_values(records, field)
        missing = sum((old_values - new_values).values())
        print(f"  {field}: {sum(old_values.values())} -> {sum(new_values.values())}")
        if missing:
            print(
                f"  WARNING: {missing} existing {field} values have no exact "
                "counterpart in the import. Review manually."
            )
    print("Review the full CSV diff before replacing the published catalog.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Google Sheets XLSX export")
    parser.add_argument(
        "--output", type=Path, default=STAGED_CATALOG,
        help="Destination CSV (default: a separate staged catalog)",
    )
    parser.add_argument(
        "--apply", action="store_true",
        help="Allow replacing an existing destination after manual review",
    )
    arguments = parser.parse_args()
    try:
        records, data = prepare_import(arguments.source)
        report_changes(CATALOG, records)
        if arguments.output.resolve() != CATALOG.resolve():
            report_changes(arguments.output, records)
        write_candidate(arguments.source, arguments.output, data, apply=arguments.apply)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Import failed: {error}\n")
    print(f"Imported {len(records)} publications into {arguments.output}")
    print(
        f"Search-author annotations: {sum(bool(row[SEARCH_AUTHORS]) for row in records)}"
    )
    print(
        f"Additional-category annotations: {sum(bool(row[ADDITIONAL_CATEGORIES]) for row in records)}"
    )


if __name__ == "__main__":
    main()
