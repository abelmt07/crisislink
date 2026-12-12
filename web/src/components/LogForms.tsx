import { useState } from "react";
import type { FormEvent } from "react";
import { ORG_TYPES, RESOURCE_TYPES } from "../lib/constants";
import { titleCase } from "../lib/format";
import { useCreate } from "../lib/useCreate";
import type { CreatedResponse, IntakeDraft, OrgOption, Urgency } from "../lib/types";
import { SelectField, TextAreaField, TextField, UrgencyField } from "./form";
import { Button } from "./ui";

type FormProps = { orgs: OrgOption[]; onLogged: (text: string) => void };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\d{10}$/;

const zonesOf = (orgs: OrgOption[]) => [...new Set(orgs.map((org) => org.zone))].sort();

const orgOptions = (orgs: OrgOption[]) =>
  orgs.map((org) => ({ value: String(org.org_id), label: `${org.org_name} (${org.zone})` }));

const typeOptions = RESOURCE_TYPES.map((type) => ({ value: type, label: titleCase(type) }));

const auditNote = (response: CreatedResponse) =>
  response.audit_saved ? "" : " The activity entry could not be saved, but the record is stored.";

/** Moves focus to the first field with a problem, in page order. */
function focusFirst(order: string[], errors: Record<string, string>, prefix: string) {
  const key = order.find((name) => errors[name]);
  if (key) document.getElementById(`${prefix}${key}`)?.focus();
}

function FormBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-md border border-critical-line bg-critical-soft px-6 py-4 text-sm">
      {message}
    </div>
  );
}

function SubmitRow({ label, busy }: { label: string; busy: boolean }) {
  return (
    <div className="flex justify-end">
      <Button type="submit" variant="primary" loading={busy}>
        {label}
      </Button>
    </div>
  );
}

function ZoneField({
  id,
  value,
  onChange,
  error,
  zones,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  zones: string[];
}) {
  const listId = `${id}-options`;
  return (
    <>
      <TextField
        id={id}
        label="Zone"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        error={error}
        hint="Use the same spelling as existing zones, for example Zone-A."
        list={listId}
        autoComplete="off"
        maxLength={50}
      />
      <datalist id={listId}>
        {zones.map((zone) => (
          <option key={zone} value={zone} />
        ))}
      </datalist>
    </>
  );
}

export function RequestForm({ orgs, onLogged, initial }: FormProps & { initial?: IntakeDraft }) {
  const [orgId, setOrgId] = useState("");
  const [resourceType, setResourceType] = useState(initial?.resource_type ?? "FOOD");
  const [resourceName, setResourceName] = useState(initial?.resource_name ?? "");
  const [quantity, setQuantity] = useState(initial?.quantity != null ? String(initial.quantity) : "");
  const [unit, setUnit] = useState(initial?.unit ?? "units");
  const [urgency, setUrgency] = useState<Urgency | null>(initial?.urgency ?? null);
  const [zone, setZone] = useState(initial?.zone ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { mutation, serverErrors, formError } = useCreate({
    path: "/api/requests",
    afterSuccess: (response) => {
      onLogged(`Request #${response.id} logged. It waits for the next auto-match.${auditNote(response)}`);
      setResourceName("");
      setQuantity("");
      setDescription("");
      setErrors({});
    },
  });

  const shown = { ...errors, ...serverErrors };

  const chooseOrg = (value: string) => {
    setOrgId(value);
    const org = orgs.find((item) => String(item.org_id) === value);
    if (org && !zone.trim()) setZone(org.zone);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!orgId) found.org_id = "Choose the organisation making the request.";
    if (!resourceName.trim()) found.resource_name = "Name the resource, for example Drinking water cans.";
    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount < 1) found.quantity = "Enter a whole number of at least 1.";
    if (!urgency) found.urgency = "Choose how urgent this is. The report did not say.";
    if (!zone.trim()) found.zone = "Enter the zone, for example Zone-A.";
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirst(["org_id", "resource_name", "quantity", "urgency", "zone"], found, "req-");
      return;
    }
    if (!urgency) return;
    mutation.mutate({
      org_id: Number(orgId),
      resource_type: resourceType,
      resource_name: resourceName.trim(),
      quantity: amount,
      unit: unit.trim() || "units",
      urgency,
      zone: zone.trim(),
      description: description.trim(),
    });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <SelectField
        id="req-org_id"
        label="Organisation"
        value={orgId}
        onChange={(event) => chooseOrg(event.target.value)}
        options={orgOptions(orgs)}
        placeholder="Choose an organisation"
        error={shown.org_id}
      />
      <div className="grid gap-6 sm:grid-cols-2">
        <SelectField
          id="req-resource_type"
          label="Resource type"
          value={resourceType}
          onChange={(event) => setResourceType(event.target.value)}
          options={typeOptions}
          error={shown.resource_type}
        />
        <TextField
          id="req-resource_name"
          label="Resource name"
          value={resourceName}
          onChange={(event) => setResourceName(event.target.value)}
          placeholder="Drinking water cans"
          maxLength={200}
          error={shown.resource_name}
        />
        <TextField
          id="req-quantity"
          label="Quantity"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          error={shown.quantity}
        />
        <TextField
          id="req-unit"
          label="Unit"
          value={unit}
          onChange={(event) => setUnit(event.target.value)}
          maxLength={20}
          error={shown.unit}
        />
      </div>
      <UrgencyField idPrefix="req" value={urgency} onChange={setUrgency} error={shown.urgency} />
      <ZoneField id="req-zone" value={zone} onChange={setZone} error={shown.zone} zones={zonesOf(orgs)} />
      <TextAreaField
        id="req-description"
        label="Details"
        hint="Optional. What is needed and why."
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        maxLength={2000}
        error={shown.description}
      />
      <FormBanner message={formError} />
      <SubmitRow label="Log request" busy={mutation.isPending} />
    </form>
  );
}

export function SupplyForm({ orgs, onLogged }: FormProps) {
  const [orgId, setOrgId] = useState("");
  const [resourceType, setResourceType] = useState("FOOD");
  const [resourceName, setResourceName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("units");
  const [zone, setZone] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { mutation, serverErrors, formError } = useCreate({
    path: "/api/supplies",
    afterSuccess: (response) => {
      onLogged(`Supply #${response.id} listed. It is available to the next auto-match.${auditNote(response)}`);
      setResourceName("");
      setQuantity("");
      setErrors({});
    },
  });

  const shown = { ...errors, ...serverErrors };

  const chooseOrg = (value: string) => {
    setOrgId(value);
    const org = orgs.find((item) => String(item.org_id) === value);
    if (org && !zone.trim()) setZone(org.zone);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!orgId) found.org_id = "Choose the organisation supplying this stock.";
    if (!resourceName.trim()) found.resource_name = "Name the resource, for example First aid kits.";
    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount < 1) found.quantity = "Enter a whole number of at least 1.";
    if (!zone.trim()) found.zone = "Enter the zone where the stock is held, for example Zone-A.";
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirst(["org_id", "resource_name", "quantity", "zone"], found, "sup-");
      return;
    }
    mutation.mutate({
      org_id: Number(orgId),
      resource_type: resourceType,
      resource_name: resourceName.trim(),
      quantity: amount,
      unit: unit.trim() || "units",
      zone: zone.trim(),
    });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <SelectField
        id="sup-org_id"
        label="Organisation"
        value={orgId}
        onChange={(event) => chooseOrg(event.target.value)}
        options={orgOptions(orgs)}
        placeholder="Choose an organisation"
        error={shown.org_id}
      />
      <div className="grid gap-6 sm:grid-cols-2">
        <SelectField
          id="sup-resource_type"
          label="Resource type"
          value={resourceType}
          onChange={(event) => setResourceType(event.target.value)}
          options={typeOptions}
          error={shown.resource_type}
        />
        <TextField
          id="sup-resource_name"
          label="Resource name"
          value={resourceName}
          onChange={(event) => setResourceName(event.target.value)}
          placeholder="First aid kits"
          maxLength={200}
          error={shown.resource_name}
        />
        <TextField
          id="sup-quantity"
          label="Quantity available"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          error={shown.quantity}
        />
        <TextField
          id="sup-unit"
          label="Unit"
          value={unit}
          onChange={(event) => setUnit(event.target.value)}
          maxLength={20}
          error={shown.unit}
        />
      </div>
      <ZoneField id="sup-zone" value={zone} onChange={setZone} error={shown.zone} zones={zonesOf(orgs)} />
      <FormBanner message={formError} />
      <SubmitRow label="List supply" busy={mutation.isPending} />
    </form>
  );
}

export function OrganisationForm({ orgs, onLogged }: FormProps) {
  const [name, setName] = useState("");
  const [orgType, setOrgType] = useState("NGO");
  const [person, setPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [zone, setZone] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { mutation, serverErrors, formError } = useCreate({
    path: "/api/organizations",
    afterSuccess: (response) => {
      onLogged(`Organisation #${response.id} registered. You can now log requests and supplies for it.${auditNote(response)}`);
      setName("");
      setPerson("");
      setPhone("");
      setEmail("");
      setErrors({});
    },
  });

  const shown = { ...errors, ...serverErrors };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!name.trim()) found.org_name = "Enter the organisation's name.";
    if (!person.trim()) found.contact_person = "Enter a contact person.";
    if (!PHONE.test(phone.trim())) found.contact_phone = "Phone must be exactly 10 digits.";
    if (!EMAIL.test(email.trim())) found.contact_email = "Enter a valid email address.";
    if (!zone.trim()) found.zone = "Enter the zone the organisation works in, for example Zone-A.";
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirst(["org_name", "contact_person", "contact_phone", "contact_email", "zone"], found, "org-");
      return;
    }
    mutation.mutate({
      org_name: name.trim(),
      org_type: orgType,
      contact_person: person.trim(),
      contact_phone: phone.trim(),
      contact_email: email.trim(),
      zone: zone.trim(),
    });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <TextField
          id="org-org_name"
          label="Organisation name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Goonj Foundation"
          maxLength={150}
          error={shown.org_name}
        />
        <SelectField
          id="org-org_type"
          label="Type"
          value={orgType}
          onChange={(event) => setOrgType(event.target.value)}
          options={ORG_TYPES.map((type) => ({ value: type, label: titleCase(type) }))}
          error={shown.org_type}
        />
        <TextField
          id="org-contact_person"
          label="Contact person"
          value={person}
          onChange={(event) => setPerson(event.target.value)}
          autoComplete="name"
          maxLength={100}
          error={shown.contact_person}
        />
        <TextField
          id="org-contact_phone"
          label="Phone"
          hint="10 digits, no spaces."
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          inputMode="numeric"
          autoComplete="tel"
          maxLength={10}
          error={shown.contact_phone}
        />
      </div>
      <TextField
        id="org-contact_email"
        label="Email"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        autoComplete="email"
        maxLength={100}
        error={shown.contact_email}
      />
      <ZoneField id="org-zone" value={zone} onChange={setZone} error={shown.zone} zones={zonesOf(orgs)} />
      <FormBanner message={formError} />
      <SubmitRow label="Register organisation" busy={mutation.isPending} />
    </form>
  );
}
