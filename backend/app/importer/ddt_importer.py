
from __future__ import annotations

from datetime import datetime
import hashlib
import re
from pathlib import Path
from decimal import Decimal
from typing import Tuple, List

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database.models import (
    Customer,
    DeliveryNote,
    DeliveryNoteLine,
    Order,
    OrderLine,
    Product,
)
from app.normalization import (
    normalize_product_code,
    normalize_unit_code,
    normalize_customer_name,
    normalize_vat_number,
)
from app.parser.ddt_parser import ParsedDDT, parse_ddt


class DuplicateDDTError(ValueError):
    pass


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _find_customer(db: Session, parsed: ParsedDDT) -> Customer | None:
    if parsed.customer_vat:
        key = normalize_vat_number(parsed.customer_vat)
        if key:
            customer = next(
                (
                    candidate
                    for candidate in db.scalars(select(Customer)).all()
                    if normalize_vat_number(candidate.vat_number) == key
                ),
                None,
            )
            if customer:
                return customer

    if parsed.customer_name:
        return db.scalar(
            select(Customer).where(
                func.lower(Customer.name)
                == normalize_customer_name(parsed.customer_name).lower()
            )
        )

    return None


def _normalize_order_reference(value: str | None) -> str:
    """Normalize order references for matching across supplier document formats."""
    if not value:
        return ""
    return value.strip().upper().replace(" ", "")


def _parse_order_reference(value: str | None) -> tuple[str | None, str]:
    raw = _normalize_order_reference(value)
    if not raw:
        return None, ""

    match = re.fullmatch(r"(20\d{2})/(.+)", raw)
    if match:
        return (
            match.group(1)[2:],
            match.group(2).replace("/", "").replace("-", ""),
        )

    match = re.fullmatch(r"(.+)/(\d{2})", raw)
    if match:
        return (
            match.group(2),
            match.group(1).replace("/", "").replace("-", ""),
        )

    return None, raw.replace("/", "").replace("-", "")


def order_references_match(left: str | None, right: str | None) -> bool:
    left_year, left_body = _parse_order_reference(left)
    right_year, right_body = _parse_order_reference(right)

    # Ignora la revisione finale V0, V1, V2 ecc.
    # Esempio: 12345V0 e 12345V1 diventano entrambi 12345.
    left_body = re.sub(r"V\d+$", "", left_body)
    right_body = re.sub(r"V\d+$", "", right_body)

    if not left_body or not right_body or left_body != right_body:
        return False

    # Se entrambi gli anni sono presenti, devono coincidere.
    return not left_year or not right_year or left_year == right_year


def _find_order(
    db: Session,
    parsed: ParsedDDT,
    customer: Customer | None,
) -> Order | None:
    if not parsed.order_reference:
        return None

    ref = parsed.order_reference.strip()

    order = db.scalar(select(Order).where(Order.order_number == ref))
    if order and (customer is None or order.customer_id == customer.id):
        return order

    for candidate in db.scalars(
        select(Order).order_by(Order.order_date.desc())
    ).all():
        if (
            (customer is None or candidate.customer_id == customer.id)
            and order_references_match(ref, candidate.order_number)
        ):
            return candidate

    return None


def _find_product(db: Session, code: str) -> Product | None:
    key = normalize_product_code(code)
    if not key:
        return None

    return db.scalar(
        select(Product).where(
            func.upper(
                func.replace(Product.supplier_product_code, " ", "")
            ) == key
        )
    )


# ---------------------------------------------------------------------------
# NUOVA LOGICA DI ABBINAMENTO CODICI DDT / ORDINE
# ---------------------------------------------------------------------------

def _product_code_aliases(value: str | None) -> set[str]:
    """
    Estrae le possibili forme di un codice articolo.

    Esempi:
        BE-PAS1915 -> BEPAS1915, PAS1915
        BE PAS1915 -> BEPAS1915, PAS1915
        PAS1915    -> PAS1915

    Le parole descrittive vengono ignorate: vengono considerate come
    identificativi soltanto le sequenze alfanumeriche di almeno 4 caratteri
    che contengono almeno una cifra.
    """
    if not value:
        return set()

    raw = str(value).upper()
    compact = re.sub(r"[^A-Z0-9]", "", raw)

    aliases: set[str] = set()

    if compact:
        aliases.add(compact)

    tokens = re.findall(r"[A-Z0-9]+", raw)

    for token in tokens:
        if len(token) >= 4 and any(char.isdigit() for char in token):
            aliases.add(token)

    return aliases


def _order_line_match_score(
    ddt_line: DeliveryNoteLine,
    order_line: OrderLine,
    product: Product | None,
) -> int:
    """
    Restituisce la forza della corrispondenza tra una riga DDT e una riga ordine.

    3 = codice DDT corrispondente al codice prodotto dell'ordine.
    2 = codice DDT trovato nella descrizione dell'ordine.
    1 = codice prodotto dell'ordine trovato nella descrizione del DDT.
    0 = nessuna corrispondenza.

    Non viene utilizzata una semplice somiglianza testuale delle descrizioni.
    """

    ddt_code = _product_code_aliases(ddt_line.supplier_product_code)

    order_code = _product_code_aliases(
        product.supplier_product_code if product else None
    )

    # PRIORITÀ 1:
    # Il codice del DDT coincide con il codice articolo dell'ordine,
    # anche se uno dei due contiene prefissi o separatori differenti.
    if ddt_code and order_code and ddt_code.intersection(order_code):
        return 3

    # PRIORITÀ 2:
    # Il codice corretto del DDT è scritto nella descrizione dell'ordine.
    order_description = _product_code_aliases(
        order_line.description_snapshot
    )

    if product and product.description:
        order_description.update(
            _product_code_aliases(product.description)
        )

    if ddt_code and order_description and ddt_code.intersection(order_description):
        return 2

    # PRIORITÀ 3:
    # Il codice articolo dell'ordine è riportato nella descrizione del DDT.
    ddt_description = _product_code_aliases(ddt_line.description)

    if (
        order_code
        and ddt_description
        and order_code.intersection(ddt_description)
    ):
        return 1

    return 0


def _remaining_order_quantity(
    db: Session,
    order_line: OrderLine,
) -> Decimal:
    """Calcola la quantità ancora disponibile per una riga ordine."""

    delivered = db.scalars(
        select(DeliveryNoteLine).where(
            DeliveryNoteLine.order_line_id == order_line.id,
            DeliveryNoteLine.is_gift.is_(False),
        )
    ).all()

    delivered_quantity = sum(
        (Decimal(x.quantity or 0) for x in delivered),
        Decimal("0"),
    )

    return Decimal(order_line.quantity or 0) - delivered_quantity


def _find_matching_order_line(
    db: Session,
    ddt_line: DeliveryNoteLine,
    order: Order,
) -> OrderLine | None:
    """
    Individua la riga dell'ordine corrispondente alla riga DDT.

    Se più righe dell'ordine corrispondono allo stesso prodotto, distribuisce
    le quantità privilegiando la riga con maggiore quantità residua.

    Se invece il codice identifica prodotti distinti, non effettua
    un collegamento automatico ambiguo.
    """

    scored_candidates: list[tuple[int, OrderLine, Product | None]] = []

    for order_line in order.lines:
        product = (
            db.get(Product, order_line.product_id)
            if order_line.product_id
            else None
        )

        score = _order_line_match_score(
            ddt_line,
            order_line,
            product,
        )

        if score > 0:
            scored_candidates.append(
                (score, order_line, product)
            )

    if not scored_candidates:
        return None

    # Si considera soltanto il criterio di corrispondenza più forte.
    best_score = max(item[0] for item in scored_candidates)

    candidates = [
        item
        for item in scored_candidates
        if item[0] == best_score
    ]

    # Evita di collegare automaticamente prodotti diversi che contengono
    # lo stesso codice o una sua variante nella descrizione.
    product_identities: set[tuple[str, str]] = set()

    for _, order_line, product in candidates:
        if order_line.product_id:
            product_identities.add(
                ("id", str(order_line.product_id))
            )
        elif product:
            product_identities.add(
                (
                    "code",
                    normalize_product_code(
                        product.supplier_product_code
                    ),
                )
            )
        else:
            product_identities.add(
                (
                    "description",
                    normalize_product_code(
                        order_line.description_snapshot or ""
                    ),
                )
            )

    if len(product_identities) > 1:
        return None

    # Se lo stesso prodotto compare più volte nell'ordine, preferisce
    # la riga che ha ancora più quantità da ricevere.
    candidates.sort(
        key=lambda item: _remaining_order_quantity(db, item[1]),
        reverse=True,
    )

    positive_candidates = [
        item
        for item in candidates
        if _remaining_order_quantity(db, item[1]) > 0
    ]

    selected = (
        positive_candidates[0]
        if positive_candidates
        else candidates[0]
    )

    return selected[1]


def _link_lines(
    db: Session,
    ddt: DeliveryNote,
    order: Order | None,
) -> None:
    """Collega le righe DDT alle righe dell'ordine."""

    for line in ddt.lines:
        product = _find_product(
            db,
            line.supplier_product_code,
        )

        line.product_id = product.id if product else None
        line.is_unordered = False
        line.order_line_id = None

        if not order:
            continue

        target = _find_matching_order_line(
            db,
            line,
            order,
        )

        if target:
            line.order_line_id = target.id

            if target.product_id:
                line.product_id = target.product_id
        else:
            line.is_unordered = True


# ---------------------------------------------------------------------------
# STATO DDT
# ---------------------------------------------------------------------------

def refresh_ddt_status(
    db: Session,
    ddt: DeliveryNote,
) -> None:
    """
    Aggiorna lo stato DDT sulla base dei collegamenti reali alle righe ordine.
    """

    lines = list(ddt.lines)
    real_lines = [line for line in lines if not line.is_gift]

    linked_count = sum(
        1 for line in real_lines
        if line.order_line_id is not None
    )

    if not ddt.order_id or not real_lines or linked_count == 0:
        ddt.status = "NON_COLLEGATO"
    elif linked_count < len(real_lines):
        ddt.status = "PARZIALMENTE_COLLEGATO"
    else:
        ddt.status = "COLLEGATO"


# ---------------------------------------------------------------------------
# RICALCOLO CONSEGNE PER ORDINE
# ---------------------------------------------------------------------------

def refresh_order_delivery(
    db: Session,
    order_id: int,
) -> None:
    """
    Riconcilia tutte le righe DDT associate a un ordine.

    Il collegamento viene effettuato utilizzando:
    - codice articolo normalizzato;
    - codice articolo presente nella descrizione dell'ordine;
    - codice articolo presente nella descrizione del DDT.

    Le righe vengono elaborate in ordine cronologico per evitare che
    le quantità consegnate vengano attribuite più volte.
    """

    order = db.get(Order, order_id)

    if not order:
        return

    ddt_lines = db.scalars(
        select(DeliveryNoteLine)
        .join(
            DeliveryNote,
            DeliveryNote.id == DeliveryNoteLine.ddt_id,
        )
        .where(DeliveryNote.order_id == order_id)
    ).all()

    # Aggiorna i riferimenti prodotto e azzera i vecchi collegamenti.
    for line in ddt_lines:
        product = _find_product(
            db,
            line.supplier_product_code,
        )

        line.product_id = product.id if product else None
        line.order_line_id = None
        line.is_unordered = False

    notes = db.scalars(
        select(DeliveryNote)
        .where(DeliveryNote.order_id == order_id)
        .order_by(
            DeliveryNote.ddt_date,
            DeliveryNote.id,
        )
    ).all()

    for note in notes:
        for line in note.lines:

            if line.is_gift:
                line.order_line_id = None
                line.is_unordered = False
                continue

            target = _find_matching_order_line(
                db,
                line,
                order,
            )

            if target:
                line.order_line_id = target.id
                line.is_unordered = False

                # Quando il codice del DDT è una variante del codice
                # dell'ordine, conserva il riferimento al prodotto
                # effettivamente presente nell'ordine.
                if target.product_id:
                    line.product_id = target.product_id

            else:
                line.order_line_id = None
                line.is_unordered = True

        refresh_ddt_status(db, note)


# ---------------------------------------------------------------------------
# IMPORTAZIONE DDT
# ---------------------------------------------------------------------------

def import_ddt(
    path: str | Path,
    db: Session,
) -> Tuple[DeliveryNote, List[str]]:

    path = Path(path)
    digest = sha256_file(path)
    parsed = parse_ddt(path)

    existing = db.scalar(
        select(DeliveryNote).where(
            DeliveryNote.source_hash == digest
        )
    )

    if existing:
        # Rielaborazione dello stesso PDF con il parser aggiornato.
        old_order_id = existing.order_id

        customer = _find_customer(db, parsed)

        if customer:
            existing.customer_id = customer.id

        order = _find_order(
            db,
            parsed,
            customer,
        )

        existing.order_id = order.id if order else None
        existing.ddt_number = parsed.ddt_number
        existing.ddt_date = parsed.ddt_date
        existing.order_reference = parsed.order_reference
        existing.source_filename = path.name

        old_lines = list(existing.lines)

        # Mantiene le marcature Omaggio già impostate.
        gift_flags: dict[str, list[bool]] = {}

        for line in old_lines:
            gift_flags.setdefault(
                normalize_product_code(
                    line.supplier_product_code
                ),
                [],
            ).append(bool(line.is_gift))

        for line in old_lines:
            db.delete(line)

        db.flush()

        warnings: list[str] = [
            "DDT già presente: dati rielaborati dal PDF con il parser aggiornato."
        ]

        missing_description = 0
        missing_lot = 0
        missing_expiry = 0

        for parsed_line in parsed.lines:

            if not parsed_line.description:
                missing_description += 1

            if not parsed_line.lot_number:
                missing_lot += 1

            if not parsed_line.expiry_date:
                missing_expiry += 1

            product = _find_product(
                db,
                parsed_line.supplier_product_code,
            )

            key = normalize_product_code(
                parsed_line.supplier_product_code
            )

            flags = gift_flags.get(key, [])
            is_gift = flags.pop(0) if flags else False

            db.add(
                DeliveryNoteLine(
                    ddt_id=existing.id,
                    product_id=product.id if product else None,
                    supplier_product_code=parsed_line.supplier_product_code,
                    description=parsed_line.description,
                    quantity=parsed_line.quantity,
                    unit_code=normalize_unit_code(
                        parsed_line.unit_code
                    ),
                    lot_number=parsed_line.lot_number,
                    expiry_date=parsed_line.expiry_date,
                    is_gift=is_gift,
                )
            )

            if not product:
                warnings.append(
                    "Prodotto non presente in anagrafica: "
                    f"{parsed_line.supplier_product_code}"
                )

        if missing_description:
            warnings.append(
                f"Descrizione non estratta per {missing_description} righe"
            )

        if missing_lot:
            warnings.append(
                f"Lotto non presente/estratto per {missing_lot} righe"
            )

        if missing_expiry:
            warnings.append(
                f"Scadenza non presente/estratta per {missing_expiry} righe"
            )

        db.flush()

        if old_order_id:
            refresh_order_delivery(db, old_order_id)

        if order and order.id != old_order_id:
            refresh_order_delivery(db, order.id)
        else:
            refresh_ddt_status(db, existing)

        refresh_ddt_status(db, existing)

        if existing.status == "NON_COLLEGATO":
            existing.order_id = None

        db.commit()
        db.refresh(existing)

        return existing, warnings

    customer = _find_customer(db, parsed)

    if customer is None and parsed.customer_vat:
        customer = Customer(
            name=normalize_customer_name(parsed.customer_name),
            vat_number=parsed.customer_vat,
        )
        db.add(customer)
        db.flush()

    elif customer is None and parsed.customer_name:
        customer = Customer(
            name=normalize_customer_name(parsed.customer_name),
            vat_number=f"DDT-{digest[:20]}",
        )
        db.add(customer)
        db.flush()

    order = _find_order(
        db,
        parsed,
        customer,
    )

    ddt = DeliveryNote(
        ddt_number=parsed.ddt_number,
        ddt_date=parsed.ddt_date,
        customer_id=customer.id if customer else None,
        order_id=order.id if order else None,
        source_filename=path.name,
        source_hash=digest,
        order_reference=parsed.order_reference,
    )

    db.add(ddt)
    db.flush()

    warnings: list[str] = []

    missing_description = 0
    missing_lot = 0
    missing_expiry = 0

    for parsed_line in parsed.lines:

        if not parsed_line.description:
            missing_description += 1

        if not parsed_line.lot_number:
            missing_lot += 1

        if not parsed_line.expiry_date:
            missing_expiry += 1

        product = _find_product(
            db,
            parsed_line.supplier_product_code,
        )

        line = DeliveryNoteLine(
            ddt_id=ddt.id,
            product_id=product.id if product else None,
            supplier_product_code=parsed_line.supplier_product_code,
            description=parsed_line.description,
            quantity=parsed_line.quantity,
            unit_code=normalize_unit_code(
                parsed_line.unit_code
            ),
            lot_number=parsed_line.lot_number,
            expiry_date=parsed_line.expiry_date,
        )

        db.add(line)

        if not product:
            warnings.append(
                "Prodotto non presente in anagrafica: "
                f"{parsed_line.supplier_product_code}"
            )

    db.flush()

    if missing_description:
        warnings.append(
            f"Descrizione non estratta per {missing_description} righe"
        )

    if missing_lot:
        warnings.append(
            f"Lotto non presente/estratto per {missing_lot} righe"
        )

    if missing_expiry:
        warnings.append(
            f"Scadenza non presente/estratta per {missing_expiry} righe"
        )

    if order:
        refresh_order_delivery(db, order.id)
        refresh_ddt_status(db, ddt)

        if ddt.status == "NON_COLLEGATO":
            ddt.order_id = None

    else:
        refresh_ddt_status(db, ddt)

    db.commit()
    db.refresh(ddt)

    return ddt, warnings


# ---------------------------------------------------------------------------
# COLLEGAMENTO MANUALE DDT -> ORDINE
# ---------------------------------------------------------------------------

def relink_ddt(
    db: Session,
    ddt: DeliveryNote,
    order: Order | None,
) -> None:
    """
    Collega un DDT a un ordine e riconcilia immediatamente le sue righe.
    """

    old_order_id = ddt.order_id

    ddt.order_id = order.id if order else None

    if order and not ddt.customer_id:
        ddt.customer_id = order.customer_id

    if order:
        refresh_order_delivery(
            db,
            order.id,
        )

        db.flush()

        refresh_ddt_status(
            db,
            ddt,
        )

        if ddt.status == "NON_COLLEGATO":
            ddt.order_id = None

    else:
        for line in ddt.lines:
            line.order_line_id = None
            line.is_unordered = False

        refresh_ddt_status(
            db,
            ddt,
        )

    if old_order_id and old_order_id != ddt.order_id:
        refresh_order_delivery(
            db,
            old_order_id,
        )

    db.flush()

    refresh_ddt_status(
        db,
        ddt,
    )

    db.commit()


# ---------------------------------------------------------------------------
# COLLEGAMENTO DDT IN ATTESA QUANDO VIENE CREATO UN ORDINE
# ---------------------------------------------------------------------------

def link_pending_ddts_for_order(
    db: Session,
    order: Order,
) -> int:
    """
    Collega i DDT precedentemente importati che fanno riferimento
    a un ordine non ancora presente nel database.
    """

    candidates = db.scalars(
        select(DeliveryNote).where(
            DeliveryNote.order_id.is_(None),
            DeliveryNote.order_reference.is_not(None),
        )
    ).all()

    order_customer = db.get(
        Customer,
        order.customer_id,
    )

    order_customer_name = (
        normalize_customer_name(order_customer.name)
        if order_customer
        else ""
    )

    order_customer_vat = (
        (order_customer.vat_number or "").strip().upper()
        if order_customer
        else ""
    )

    linked = 0

    for ddt in candidates:

        same_customer = (
            ddt.customer_id == order.customer_id
        )

        if (
            not same_customer
            and ddt.customer_id
            and order_customer
        ):
            ddt_customer = db.get(
                Customer,
                ddt.customer_id,
            )

            if ddt_customer:
                same_customer = (
                    normalize_customer_name(
                        ddt_customer.name
                    ).casefold()
                    == order_customer_name.casefold()
                    or (
                        (ddt_customer.vat_number or "").strip().upper()
                        == order_customer_vat
                    )
                )

        if (
            same_customer
            and order_references_match(
                ddt.order_reference,
                order.order_number,
            )
        ):
            ddt.order_id = order.id

            refresh_order_delivery(
                db,
                order.id,
            )

            refresh_ddt_status(
                db,
                ddt,
            )

            if ddt.status != "NON_COLLEGATO":
                linked += 1
            else:
                ddt.order_id = None

    if linked:
        db.commit()

    return linked
