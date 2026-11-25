"use client";

import { useTransition, type FormEvent } from "react";

/**
 * onSubmit handler that runs a form action without React's automatic form reset.
 * With `<form action={...}>`, React resets the form after the action, which puts
 * controlled checkboxes back to their initial ticks on screen while their state keeps
 * the new value. Use this for forms whose inputs are controlled by state.
 */
export function useSubmitWithoutReset(action: (data: FormData) => void) {
  const [, startTransition] = useTransition();
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
}
