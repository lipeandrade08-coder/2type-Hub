"use client";

import { useState } from "react";

const weekdays = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

export function WeekdayFields({ initialMonth }: { initialMonth: string }) {
  const [month, setMonth] = useState(initialMonth);
  const [days, setDays] = useState<number[]>([]);
  const [hours, setHours] = useState<Record<number, string>>({});
  const [year, monthIndex] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const dates = Array.from({ length: lastDay }, (_, index) => {
    const number = index + 1;
    const weekday = new Date(Date.UTC(year, monthIndex - 1, number)).getUTCDay() || 7;
    return { number, weekday };
  }).filter(({ weekday }) => days.includes(weekday));

  return <div className="task-form weekday-fields">
    <label>Mês das publicações<input name="month" type="month" required value={month} onChange={(event) => setMonth(event.target.value)} /></label>
    <fieldset className="plan-days">
      <legend>Dias da semana</legend>
      {weekdays.map((day, index) => <label key={day}>
        <input type="checkbox" name="weekday" value={index + 1} checked={days.includes(index + 1)}
          onChange={(event) => setDays(event.target.checked ? [...days, index + 1] : days.filter((value) => value !== index + 1))} />
        {day}
      </label>)}
    </fieldset>
    {days.length > 0 && <fieldset className="task-resource-editor">
      <legend>Horários de publicação (Brasília)</legend>
      <div className="weekday-times">
        {weekdays.map((day, index) => days.includes(index + 1) && <label key={day}>
          {day}<input name={`time-${index + 1}`} type="time" required value={hours[index + 1] ?? "09:00"}
            onChange={(event) => setHours({ ...hours, [index + 1]: event.target.value })} />
        </label>)}
      </div>
    </fieldset>}
    <div className="weekday-preview" aria-live="polite">
      <strong>{days.length} {days.length === 1 ? "dia" : "dias"} por semana · {dates.length} {dates.length === 1 ? "publicação" : "publicações"} no mês</strong>
      <p>{dates.length ? dates.map(({ number, weekday }) =>
        `${String(number).padStart(2, "0")}/${String(monthIndex).padStart(2, "0")} às ${hours[weekday] ?? "09:00"}`).join(" · ") :
        "Selecione os dias para ver as datas."}</p>
    </div>
  </div>;
}
