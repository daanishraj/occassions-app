import { Button, Flex, Modal, Select, TextInput } from "@mantine/core";
import { isNotEmpty, useForm } from "@mantine/form";
import { Month, Occasion } from "@occasions/types";
import React from "react";
import useEditOccasion from "../../hooks/use-edit-occasion";
import {
  REMINDER_FIELD_DESCRIPTION,
  REMINDER_FIELD_LABEL,
  reminderToSelectValue,
  selectDayOptions,
  selectMonthOptions,
  selectOccassionOptions,
  selectReminderOptions,
  selectValueToReminder,
} from "../../types";
import styles from "./styles.module.css";

const EDIT_DIALOG_TITLE = "Edit an Occassion";

type TProps = {
  occasion: Occasion;
  onClose: () => void;
};

// Select inputs hold strings, so day and remindDaysBefore are strings in the form.
type EditOccasionForm = Omit<Occasion, "userId" | "id" | "day" | "remindDaysBefore"> & {
  day: string;
  remindDaysBefore: string;
};

const EditOccasionDialog: React.FC<TProps> = ({ occasion, onClose }: TProps) => {
  const [dayOptions, setDayOptions] = React.useState<string[]>(selectDayOptions);
  const { editOccasion } = useEditOccasion(onClose);
  
  const form = useForm<EditOccasionForm>({
    mode: "controlled",
    validateInputOnChange: true,
    initialValues: {
      name: occasion.name,
      occasionType: occasion.occasionType,
      month: occasion.month,
      day: String(occasion.day),
      remindDaysBefore: reminderToSelectValue(occasion.remindDaysBefore),
    },
    onValuesChange(values) {
      console.log({ values });
      const { month } = values;
      if (
        month === Month.JANUARY ||
        month === Month.MARCH ||
        month === Month.MAY ||
        month === Month.JULY ||
        month === Month.AUGUST ||
        month === Month.OCTOBER ||
        month === Month.DECEMBER
      ) {
        setDayOptions(Array.from({ length: 31 }, (_, index) => String(index + 1)));
        return;
      }
      if (month === Month.FEBRUARY) {
        console.log("month is February");
        setDayOptions(Array.from({ length: 29 }, (_, index) => String(index + 1)));
        return;
      }
      setDayOptions(Array.from({ length: 30 }, (_, index) => String(index + 1)));
    },
    validate: {
      name: isNotEmpty("Name cannot be empty"),
    },
  });

  const handleSubmit = () => {
    console.log(form.values)
    const payload = {
      ...form.values,
      day: Number(form.values.day),
      remindDaysBefore: selectValueToReminder(form.values.remindDaysBefore),
    };
    const editData = { id: occasion.id, userId: occasion.userId, payload }
    
    editOccasion(editData)

  };

  return (
    <Modal opened onClose={onClose} title={EDIT_DIALOG_TITLE} size="xs">
      <form onSubmit={form.onSubmit(handleSubmit)}>
        <Flex direction="column" rowGap="md">
          <TextInput
            size="sm"
            label="Name"
            placeholder="John Doe"
            key={form.key("name")}
            {...form.getInputProps("name")}
            withAsterisk
          />
          <Select
            label="Select Occassion Type"
            placeholder="birthday"
            key={form.key("occasionType")}
            data={selectOccassionOptions}
            {...form.getInputProps("occasionType")}
            withAsterisk
          />
          <Select
            label="Select Month"
            placeholder="January"
            key={form.key("month")}
            data={selectMonthOptions}
            {...form.getInputProps("month")}
            withAsterisk
          />
          <Select
            label="Select Day"
            placeholder="1"
            key={form.key("day")}
            data={dayOptions}
            {...form.getInputProps("day")}
            withAsterisk
          />
          <Select
            label={REMINDER_FIELD_LABEL}
            description={REMINDER_FIELD_DESCRIPTION}
            key={form.key("remindDaysBefore")}
            data={selectReminderOptions}
            {...form.getInputProps("remindDaysBefore")}
            allowDeselect={false}
          />
        </Flex>
        <Button className={styles.submitButton} type="submit" mt="sm">
          Save
        </Button>
      </form>
    </Modal>
  );
};

export default EditOccasionDialog;
