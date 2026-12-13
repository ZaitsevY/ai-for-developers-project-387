import {
  createBooking,
  createMeetingType,
  getAvailability,
  getBooking,
  getMeetingType,
  getMeetingTypes,
  getOwner,
  getUpcomingBookings,
} from "@booking/api-client";
import type { CreateBookingInput, MeetingTypeInput } from "@booking/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const queryKeys = {
  owner: ["owner"] as const,
  meetingTypes: ["meeting-types"] as const,
  meetingType: (id: string) => ["meeting-type", id] as const,
  availability: (id: string) => ["availability", id] as const,
  booking: (id: string) => ["booking", id] as const,
  upcoming: ["upcoming-bookings"] as const,
};

export function useOwner() {
  return useQuery({
    queryKey: queryKeys.owner,
    queryFn: () => getOwner(),
  });
}

export function useMeetingTypes() {
  return useQuery({
    queryKey: queryKeys.meetingTypes,
    queryFn: () => getMeetingTypes(),
  });
}

export function useMeetingType(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.meetingType(id ?? ""),
    queryFn: () => getMeetingType(id as string),
    enabled: Boolean(id),
  });
}

export function useAvailability(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.availability(id ?? ""),
    queryFn: () => getAvailability(id as string),
    enabled: Boolean(id),
  });
}

export function useBooking(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.booking(id ?? ""),
    queryFn: () => getBooking(id as string),
    enabled: Boolean(id),
  });
}

export function useUpcomingBookings() {
  return useQuery({
    queryKey: queryKeys.upcoming,
    queryFn: () => getUpcomingBookings(),
  });
}

export function useCreateMeetingType() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: MeetingTypeInput) => createMeetingType(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.meetingTypes });
    },
  });
}

export function useCreateBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateBookingInput) => createBooking(input),
    onSuccess: (booking) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.availability(booking.meetingTypeId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.upcoming });
    },
  });
}
