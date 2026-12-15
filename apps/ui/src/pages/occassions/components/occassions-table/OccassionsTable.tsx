import { Table } from "@mantine/core";
import { Occasion } from "@occasions/types";
import { IconEdit, IconTrash } from "@tabler/icons-react";
import React from "react";
import useDeleteOccasion from "../../hooks/use-delete-occasion";
import { formatReminder } from "../../types";
import EditOccasionDialog from "../edit-occasion-dialog";

type Props = {
  userId: string;
  occassions: Occasion[];
}

const OccasionsTable = ({ occassions, userId }: Props) => {
  const [selectedOccasionForEdit, setSelectedOccasionForEdit] = React.useState<Occasion | null>(null);
  const { deleteOccasion } = useDeleteOccasion();
  

  const onEditOccassion = async (occasion: Occasion) => {
    setSelectedOccasionForEdit(occasion)
  };

  const onFinishEditing = () => {
    setSelectedOccasionForEdit(null);
  };
  const rows = occassions.map((occasion: Occasion) => {
    const { id, name, occasionType, month, day, remindDaysBefore } = occasion;
    return (
    <Table.Tr key={id}>
      <Table.Td>{name}</Table.Td>
      <Table.Td>{occasionType}</Table.Td>
      <Table.Td>{month}</Table.Td>
      <Table.Td>{day}</Table.Td>
      <Table.Td>{formatReminder(remindDaysBefore)}</Table.Td>
      <Table.Td>
        <IconEdit onClick={() => onEditOccassion({ ...occasion, userId })}/>
        <IconTrash onClick={() => deleteOccasion({ id, userId })} />
      </Table.Td>
    </Table.Tr>
    );
  });

  return (
    <Table data-testid="occasions-table">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Name</Table.Th>
          <Table.Th>Occassion Type</Table.Th>
          <Table.Th>Month</Table.Th>
          <Table.Th>Day</Table.Th>
          <Table.Th>Reminder</Table.Th>
          <Table.Th>Actions</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>{rows}</Table.Tbody>
      {selectedOccasionForEdit && <EditOccasionDialog occasion={selectedOccasionForEdit} onClose={onFinishEditing} />}
    </Table>
  );
};

export default OccasionsTable;
