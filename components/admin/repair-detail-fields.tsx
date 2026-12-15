"use client";

import { ServiceMultiSelect } from "@/components/repair/service-multi-select";
import { brandsByDevice, deviceTypes, services, splitServices, type DeviceType } from "@/lib/repair/catalog";
import { useMemo, useState } from "react";

export function RepairDetailFields({
  deviceType,
  brand,
  model,
  serialNumber,
  serviceType,
  issueDescription,
  customerNote,
}: {
  deviceType: string;
  brand: string;
  model: string;
  serialNumber: string | null;
  serviceType: string;
  issueDescription: string;
  customerNote: string | null;
}) {
  const initialDevice = (deviceTypes as readonly string[]).includes(deviceType) ? (deviceType as DeviceType) : deviceTypes[0];
  const [device, setDevice] = useState<DeviceType>(initialDevice);
  const [selectedBrand, setSelectedBrand] = useState(brand);
  const [selectedServices, setSelectedServices] = useState(() => {
    const current = splitServices(serviceType);
    return current.length ? current : [services[0]];
  });
  const brands = useMemo(() => {
    const options = brandsByDevice[device];
    return device === initialDevice && brand && !options.includes(brand) ? [brand, ...options] : options;
  }, [brand, device, initialDevice]);
  const serviceOptions = useMemo(() => {
    const extras = selectedServices.filter((item) => !services.includes(item));
    return extras.length ? [...extras, ...services] : services;
  }, [selectedServices]);

  return (
    <>
      <h3>Device</h3>
      <div className="admin-form-grid">
        <label>Device
          <select name="device" value={device} onChange={(event) => {
            const next = event.target.value as DeviceType;
            setDevice(next);
            const nextBrands = brandsByDevice[next];
            setSelectedBrand(nextBrands.includes(selectedBrand) ? selectedBrand : nextBrands[0]);
          }}>
            {deviceTypes.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>Brand
          <select name="brand" value={brands.includes(selectedBrand) ? selectedBrand : brands[0]} onChange={(event) => setSelectedBrand(event.target.value)}>
            {brands.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>Model<input name="model" required maxLength={100} defaultValue={model} /></label>
        <label>Serial / IMEI<input name="serial" maxLength={120} defaultValue={serialNumber ?? ""} placeholder="Optional" /></label>
        <ServiceMultiSelect
          options={serviceOptions}
          value={selectedServices}
          onChange={setSelectedServices}
        />
        <label className="field-wide">Issue<textarea name="issue" required minLength={10} maxLength={500} rows={4} defaultValue={issueDescription} /></label>
        <label className="field-wide">Customer note<textarea name="customerNote" maxLength={500} rows={3} defaultValue={customerNote ?? ""} /></label>
      </div>
    </>
  );
}
