import { Controller, Get, Query } from "@nestjs/common";
import { SubscribersService } from "./subscribers.service.js";
import { PaginationQueryDto } from "../common/dto/pagination-query.dto.js";

@Controller('admin/subscribers')
export class AdminSubscriberController {
    constructor(
        private readonly subscribersService: SubscribersService
    ) { }

    @Get('active')
    getAllActiveSubscribers(@Query() query: PaginationQueryDto) {
        return this.subscribersService.findAllActiveSubscribersForAdmin(query);
    };
}